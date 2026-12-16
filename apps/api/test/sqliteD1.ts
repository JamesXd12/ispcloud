import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

interface Sqlite {
  exec: (sql: string) => void;
  prepare: (sql: string) => {
    get: (...values: unknown[]) => Record<string, unknown> | undefined;
    all: (...values: unknown[]) => Record<string, unknown>[];
    run: (...values: unknown[]) => { changes: number | bigint };
  };
}
// Con `require`: Vitest 2 no reconoce `node:sqlite` como módulo de Node en un import.
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as { DatabaseSync: new (path: string) => Sqlite };

/** D1 en memoria para pruebas: SQLite real con las migraciones del proyecto. */
export function createTestD1(migrationsDir: string) {
  const sqlite = new DatabaseSync(':memory:');
  for (const file of readdirSync(migrationsDir).filter(name => name.endsWith('.sql')).sort()) {
    sqlite.exec(readFileSync(`${migrationsDir}/${file}`, 'utf8'));
  }
  const prepare = (sql: string) => {
    const statement = (values: unknown[]) => ({
      bind: (...next: unknown[]) => statement(next),
      first: async () => sqlite.prepare(sql).get(...values) ?? null,
      all: async () => ({ results: sqlite.prepare(sql).all(...values) }),
      run: async () => ({ meta: { changes: Number(sqlite.prepare(sql).run(...values).changes) } }),
    });
    return statement([]);
  };
  const batch = async (statements: { run: () => Promise<unknown> }[]) => {
    sqlite.exec('BEGIN');
    try {
      const results = [];
      for (const statement of statements) results.push(await statement.run());
      sqlite.exec('COMMIT');
      return results;
    } catch (error) {
      sqlite.exec('ROLLBACK');
      throw error;
    }
  };
  return { sqlite, d1: { prepare, batch } as unknown as D1Database };
}

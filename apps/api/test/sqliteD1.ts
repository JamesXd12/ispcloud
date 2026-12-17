import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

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

const MIGRATIONS = fileURLToPath(new URL('../../../packages/database/migrations', import.meta.url));

/** D1 en memoria para pruebas: SQLite real con las migraciones del proyecto, todas o desde/hasta una. */
export function createTestD1(before = '9999') {
  const sqlite = new DatabaseSync(':memory:');
  const migrate = (from: string, until: string) => {
    for (const file of readdirSync(MIGRATIONS).filter(name => name.endsWith('.sql') && name >= from && name < until).sort()) {
      sqlite.exec(readFileSync(`${MIGRATIONS}/${file}`, 'utf8'));
    }
  };
  migrate('', before);
  const prepare = (sql: string) => {
    const execute = (values: unknown[]) => /^\s*SELECT/i.test(sql)
      ? { results: sqlite.prepare(sql).all(...values), meta: { changes: 0 } }
      : { results: [], meta: { changes: Number(sqlite.prepare(sql).run(...values).changes) } };
    const statement = (values: unknown[]) => ({
      bind: (...next: unknown[]) => statement(next),
      first: async () => sqlite.prepare(sql).get(...values) ?? null,
      all: async () => execute(values),
      run: async () => execute(values),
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
  return { sqlite, migrateFrom: (from: string) => migrate(from, '9999'), d1: { prepare, batch } as unknown as D1Database };
}

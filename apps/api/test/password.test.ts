import { afterEach, describe, expect, it, vi } from 'vitest';
import app from '../src/index';

/** Workers rechaza PBKDF2 por encima de este valor; Node y workerd local no, así que se comprueba aquí. */
const WORKERS_MAX_PBKDF2_ITERATIONS = 100_000;

describe('cifrado de contraseñas', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('no supera el límite de iteraciones de Workers y la contraseña creada sirve para entrar', async () => {
    const deriveBits = vi.spyOn(crypto.subtle, 'deriveBits');
    let passwordHash = '';
    const statement = (sql: string) => ({
      bind: (...values: unknown[]) => {
        if (sql.includes('INSERT INTO users')) passwordHash = String(values[3]);
        return {
          run: async () => ({ meta: { changes: 1 } }),
          first: async () => sql.includes('users.password_hash')
            ? { user_id: 'u1', name: 'Ana', email: 'ana@prueba.test', password_hash: passwordHash, created_at: 0, role: 'owner', active: 1, tenant_id: 't1', tenant_status: 'active' }
            : null,
        };
      },
    });
    const env = {
      DB: { prepare: statement, batch: async (items: unknown[]) => items.map(() => ({ meta: { changes: 1 } })) } as unknown as D1Database,
      ASSETS: {} as Fetcher,
    };
    const post = (path: string, body: unknown) => app.request(`http://localhost${path}`, {
      method: 'POST', headers: { Origin: 'http://localhost', 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    }, env);

    const password = 'clave-de-prueba-123';
    const created = await post('/api/auth/setup', { setupToken: 'x'.repeat(40), name: 'Ana', companyName: 'ISP de prueba', email: 'ana@prueba.test', password });
    expect(created.status).toBe(200);
    expect((await post('/api/auth/login', { email: 'ana@prueba.test', password })).status).toBe(200);
    expect((await post('/api/auth/login', { email: 'ana@prueba.test', password: 'otra-clave-123' })).status).toBe(401);

    const iterations = deriveBits.mock.calls.map(([algorithm]) => (algorithm as { iterations: number }).iterations);
    expect(iterations).toHaveLength(3);
    expect(Math.max(...iterations)).toBeLessThanOrEqual(WORKERS_MAX_PBKDF2_ITERATIONS);
  });
});

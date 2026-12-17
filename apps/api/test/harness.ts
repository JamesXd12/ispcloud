import { createHash } from 'node:crypto';
import { expect } from 'vitest';
import app from '../src/index';
import { createTestD1 } from './sqliteD1';

export const PASSWORD = 'clave-de-prueba-123';
const SETUP_CODE = 'codigo-de-prueba-'.padEnd(40, 'x');

export interface CallOptions { cookie?: string; body?: unknown; origin?: string; tenant?: string }

/** API completa sobre una base en memoria, con Ana como administradora de la plataforma y de su empresa. */
export async function createHarness() {
  const db = createTestD1();
  const call = async (method: string, path: string, options: CallOptions = {}) => {
    const response = await app.request(`http://localhost${path}`, {
      method,
      headers: { Origin: options.origin ?? 'http://localhost', 'Content-Type': 'application/json', ...(options.cookie ? { Cookie: options.cookie } : {}), ...(options.tenant ? { 'X-Tenant-Id': options.tenant } : {}) },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    }, { DB: db.d1, ASSETS: {} as Fetcher });
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : null, cookie: response.headers.get('Set-Cookie')?.split(';')[0] ?? '' };
  };
  const login = (email: string, password = PASSWORD) => call('POST', '/api/auth/login', { body: { email, password } });

  const hash = createHash('sha256').update(SETUP_CODE).digest('hex');
  db.sqlite.prepare('INSERT INTO setup_tokens (id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?)').run('s1', hash, 4_000_000_000, 0);
  expect((await call('POST', '/api/auth/setup', { body: { setupToken: SETUP_CODE, name: 'Ana', companyName: 'ISP de prueba', email: 'ana@prueba.test', password: PASSWORD } })).status).toBe(200);
  return { db, call, login, owner: (await login('ana@prueba.test')).cookie };
}

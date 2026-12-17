import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';
import app from '../src/index';
import { createTestD1 } from './sqliteD1';

const MIGRATIONS = fileURLToPath(new URL('../../../packages/database/migrations', import.meta.url));
const SETUP_CODE = 'codigo-de-prueba-'.padEnd(40, 'x');
const PASSWORD = 'clave-de-prueba-123';
const LISTS = ['customers', 'services', 'invoices', 'payments', 'plans', 'tasks', 'cutEvents', 'networkDevices', 'expenses', 'cashClosures', 'customerNotes', 'attachments', 'customerActivity'];
const emptyData = () => Object.fromEntries(LISTS.map(key => [key, [] as unknown[]]));

let db: ReturnType<typeof createTestD1>;

async function call(method: string, path: string, options: { cookie?: string; body?: unknown; origin?: string; tenant?: string } = {}) {
  const response = await app.request(`http://localhost${path}`, {
    method,
    headers: { Origin: options.origin ?? 'http://localhost', 'Content-Type': 'application/json', ...(options.cookie ? { Cookie: options.cookie } : {}), ...(options.tenant ? { 'X-Tenant-Id': options.tenant } : {}) },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  }, { DB: db.d1, ASSETS: {} as Fetcher });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null, cookie: response.headers.get('Set-Cookie')?.split(';')[0] ?? '' };
}

const login = (email: string, password = PASSWORD) => call('POST', '/api/auth/login', { body: { email, password } });
const addUser = (cookie: string, email: string, role = 'operador') => call('POST', '/api/users', { cookie, body: { name: 'Persona', email, role, password: PASSWORD } });

let owner: string;

beforeEach(async () => {
  db = createTestD1(MIGRATIONS);
  const hash = createHash('sha256').update(SETUP_CODE).digest('hex');
  db.sqlite.prepare('INSERT INTO setup_tokens (id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?)').run('s1', hash, 4_000_000_000, 0);
  expect((await call('POST', '/api/auth/setup', { body: { setupToken: SETUP_CODE, name: 'Ana', companyName: 'ISP de prueba', email: 'ana@prueba.test', password: PASSWORD } })).status).toBe(200);
  owner = (await login('ana@prueba.test')).cookie;
});

describe('usuarios de la empresa', () => {
  it('el administrador crea un usuario que puede entrar a la misma empresa', async () => {
    const created = await addUser(owner, 'Luis@Prueba.test');
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ email: 'luis@prueba.test', role: 'operador', active: true, lastLoginAt: null });
    const session = await login('luis@prueba.test');
    expect(session.status).toBe(200);
    expect((await call('GET', '/api/app-data', { cookie: session.cookie })).status).toBe(200);
    const list = await call('GET', '/api/users', { cookie: owner });
    expect(list.body).toHaveLength(2);
    expect(JSON.stringify(list.body)).not.toContain('pbkdf2');
    expect(list.body.find((user: { email: string }) => user.email === 'luis@prueba.test').lastLoginAt).not.toBeNull();
  });

  it('rechaza correo repetido, datos inválidos, otro origen y a quien no es administrador', async () => {
    const created = await addUser(owner, 'luis@prueba.test');
    const repeated = await addUser(owner, 'luis@prueba.test');
    expect(repeated.status).toBe(409);
    expect(repeated.body.fields).toHaveProperty('email');
    const invalid = await call('POST', '/api/users', { cookie: owner, body: { name: '', email: 'x', role: 'owner', password: 'corta' } });
    expect(invalid.status).toBe(400);
    expect(Object.keys(invalid.body.fields).sort()).toEqual(['email', 'name', 'password', 'role']);
    expect((await call('POST', '/api/users', { cookie: owner, origin: 'http://otro.test', body: {} })).status).toBe(403);
    expect((await call('GET', '/api/users')).status).toBe(401);
    const operator = (await login('luis@prueba.test')).cookie;
    expect((await call('GET', '/api/users', { cookie: operator })).status).toBe(403);
    expect((await addUser(operator, 'otro@prueba.test')).status).toBe(403);
    expect((await call('POST', `/api/users/${created.body.id}/password`, { cookie: operator, body: { password: PASSWORD } })).status).toBe(403);
  });

  it('desactivar cierra las sesiones e impide entrar; reactivar lo permite', async () => {
    const { body: user } = await addUser(owner, 'luis@prueba.test');
    const { cookie } = await login('luis@prueba.test');
    const change = (active: boolean) => call('PUT', `/api/users/${user.id}`, { cookie: owner, body: { name: 'Luis', email: user.email, role: 'lectura', active } });
    expect((await change(false)).body).toMatchObject({ name: 'Luis', role: 'lectura', active: false });
    expect((await call('GET', '/api/auth/me', { cookie })).status).toBe(401);
    expect((await login('luis@prueba.test')).status).toBe(401);
    expect((await change(true)).status).toBe(200);
    expect((await login('luis@prueba.test')).status).toBe(200);
  });

  it('nadie se quita su propio acceso y editarse conserva el rol de dueño', async () => {
    const me = (await call('GET', '/api/auth/me', { cookie: owner })).body;
    const edit = (changes: object) => call('PUT', `/api/users/${me.id}`, { cookie: owner, body: { name: 'Ana P.', email: me.email, role: 'admin', active: true, ...changes } });
    expect((await edit({ active: false })).status).toBe(409);
    expect((await edit({ role: 'lectura' })).status).toBe(409);
    expect((await edit({})).body).toMatchObject({ name: 'Ana P.', role: 'admin' });
    expect(db.sqlite.prepare('SELECT role FROM memberships').get()).toEqual({ role: 'owner' });
  });

  it('asignar contraseña cierra sesiones y quita el bloqueo por intentos', async () => {
    const { body: user } = await addUser(owner, 'luis@prueba.test');
    const { cookie } = await login('luis@prueba.test');
    for (let attempt = 0; attempt < 5; attempt += 1) await login('luis@prueba.test', 'equivocada');
    expect((await login('luis@prueba.test')).status).toBe(429);
    expect((await call('POST', `/api/users/${user.id}/password`, { cookie: owner, body: { password: 'otra-clave-de-prueba' } })).status).toBe(204);
    expect((await call('GET', '/api/auth/me', { cookie })).status).toBe(401);
    expect((await login('luis@prueba.test', 'otra-clave-de-prueba')).status).toBe(200);
  });

  it('no deja ver ni cambiar usuarios de otra empresa', async () => {
    db.sqlite.exec(`INSERT INTO tenants VALUES ('t2', 'Otra', 'otra', 'active', 0);
      INSERT INTO users (id, email, name, password_hash, created_at) VALUES ('ajeno', 'ajeno@prueba.test', 'Ajeno', 'x', 0);
      INSERT INTO memberships (id, tenant_id, user_id, role, created_at) VALUES ('m2', 't2', 'ajeno', 'owner', 0);`);
    expect((await call('GET', '/api/users', { cookie: owner })).body).toHaveLength(1);
    expect((await call('PUT', '/api/users/ajeno', { cookie: owner, body: { name: 'X', email: 'x@prueba.test', role: 'lectura', active: false } })).status).toBe(404);
    expect((await call('POST', '/api/users/ajeno/password', { cookie: owner, body: { password: PASSWORD } })).status).toBe(404);
  });

  it('una contraseña actual incorrecta no se confunde con una sesión vencida', async () => {
    const result = await call('POST', '/api/auth/password', { cookie: owner, body: { currentPassword: 'equivocada', newPassword: 'nueva-clave-de-prueba' } });
    expect(result.status).toBe(400);
    expect(result.body.fields).toHaveProperty('currentPassword');
  });

  it('no guarda datos sobre una versión vieja y el rol de lectura no guarda', async () => {
    const start = (await call('GET', '/api/app-data', { cookie: owner })).body;
    const save = (cookie: string, version: number, customers: unknown[]) => call('PUT', '/api/app-data', { cookie, tenant: start.tenantId, body: { version, data: { ...emptyData(), customers } } });
    expect((await save(owner, start.version, [{ id: 'a' }])).body).toEqual({ version: start.version + 1 });
    expect((await save(owner, start.version, [{ id: 'b' }])).status).toBe(409);
    expect((await call('GET', '/api/app-data', { cookie: owner })).body.data.customers).toEqual([{ id: 'a' }]);
    await addUser(owner, 'ver@prueba.test', 'lectura');
    expect((await save((await login('ver@prueba.test')).cookie, start.version + 1, [])).status).toBe(403);
  });
});

describe('separación entre empresas', () => {
  const COMPANY = { companyName: 'Otra red', name: 'Beto', email: 'beto@prueba.test', password: PASSWORD };
  const addCompany = (cookie: string, changes: object = {}) => call('POST', '/api/platform/companies', { cookie, body: { ...COMPANY, ...changes } });
  const read = async (cookie: string) => (await call('GET', '/api/app-data', { cookie })).body;
  const save = (cookie: string, tenant: string | undefined, version: number, customers: unknown[]) =>
    call('PUT', '/api/app-data', { cookie, tenant, body: { version, data: { ...emptyData(), customers } } });

  it('cada empresa empieza vacía y solo ve sus datos y sus usuarios', async () => {
    expect((await addCompany(owner)).body).toMatchObject({ name: 'Otra red', active: true, users: 1, ownerEmail: 'beto@prueba.test' });
    const session = await login('beto@prueba.test');
    expect(session.body).toMatchObject({ role: 'admin', platformAdmin: false, company: { name: 'Otra red' } });
    const mine = await read(owner);
    expect((await save(owner, mine.tenantId, mine.version, [{ id: 'de-ana' }])).status).toBe(200);
    const theirs = await read(session.cookie);
    expect(theirs.tenantId).not.toBe(mine.tenantId);
    expect(theirs.data.customers).toEqual([]);
    expect((await save(session.cookie, theirs.tenantId, theirs.version, [{ id: 'de-beto' }])).status).toBe(200);
    expect((await read(owner)).data.customers).toEqual([{ id: 'de-ana' }]);
    expect((await call('GET', '/api/users', { cookie: session.cookie })).body.map((user: { email: string }) => user.email)).toEqual(['beto@prueba.test']);
    expect((await call('GET', '/api/users', { cookie: owner })).body.map((user: { email: string }) => user.email)).toEqual(['ana@prueba.test']);
  });

  it('rechaza peticiones de una pestaña que quedó abierta con otra empresa', async () => {
    const { body: company } = await addCompany(owner);
    const { cookie } = await login('beto@prueba.test');
    const mine = await read(owner);
    expect((await save(cookie, mine.tenantId, 0, [{ id: 'de-ana' }])).status).toBe(401);
    expect((await save(cookie, undefined, 0, [{ id: 'de-ana' }])).status).toBe(400);
    expect((await call('GET', '/api/app-data', { cookie, tenant: mine.tenantId })).status).toBe(401);
    expect((await call('POST', '/api/users', { cookie, tenant: mine.tenantId, body: { name: 'X', email: 'x@prueba.test', role: 'admin', password: PASSWORD } })).status).toBe(401);
    expect(await read(cookie)).toMatchObject({ tenantId: company.id, version: 0, data: emptyData() });
  });

  it('solo quien administra la plataforma gestiona empresas, y no ve sus registros', async () => {
    const { body: company } = await addCompany(owner);
    const { cookie } = await login('beto@prueba.test');
    expect((await call('GET', '/api/platform/companies', { cookie })).status).toBe(403);
    expect((await addCompany(cookie, { email: 'otro@prueba.test' })).status).toBe(403);
    expect((await call('PUT', `/api/platform/companies/${company.id}`, { cookie, body: { companyName: 'X', active: true } })).status).toBe(403);
    expect((await save(cookie, company.id, 0, [{ id: 'c1', name: 'Cliente secreto' }])).status).toBe(200);
    const list = await call('GET', '/api/platform/companies', { cookie: owner });
    expect(list.body).toHaveLength(2);
    expect(JSON.stringify(list.body)).not.toContain('Cliente secreto');
  });

  it('un correo no puede estar en dos empresas y un alta fallida no deja nada a medias', async () => {
    const repeated = await addCompany(owner, { email: 'ANA@prueba.test' });
    expect(repeated.status).toBe(409);
    expect(repeated.body.fields).toHaveProperty('email');
    expect(Object.keys((await addCompany(owner, { companyName: ' ', password: 'corta' })).body.fields).sort()).toEqual(['companyName', 'password']);
    expect(db.sqlite.prepare('SELECT COUNT(*) AS total FROM tenants').get()).toEqual({ total: 1 });
  });

  it('suspender corta el acceso, conserva los datos y no se aplica a la propia empresa', async () => {
    const { body: company } = await addCompany(owner);
    const { cookie } = await login('beto@prueba.test');
    await save(cookie, company.id, 0, [{ id: 'de-beto' }]);
    const change = (id: string, active: boolean) => call('PUT', `/api/platform/companies/${id}`, { cookie: owner, body: { companyName: 'Otra red', active } });
    expect((await change(company.id, false)).body.active).toBe(false);
    expect((await call('GET', '/api/app-data', { cookie })).status).toBe(401);
    const blocked = await login('beto@prueba.test');
    expect(blocked.status).toBe(403);
    expect(blocked.body.detail).toContain('suspendido');
    expect((await login('beto@prueba.test', 'equivocada')).status).toBe(401);
    await change(company.id, true);
    expect((await read((await login('beto@prueba.test')).cookie)).data.customers).toEqual([{ id: 'de-beto' }]);
    expect((await change((await read(owner)).tenantId, false)).status).toBe(409);
    expect((await change('no-existe', true)).status).toBe(404);
  });

  it('otro administrador no puede tomar la cuenta que administra la plataforma', async () => {
    await addUser(owner, 'luis@prueba.test', 'admin');
    const { cookie } = await login('luis@prueba.test');
    const me = (await call('GET', '/api/auth/me', { cookie: owner })).body;
    expect((await call('POST', `/api/users/${me.id}/password`, { cookie, body: { password: 'otra-clave-de-prueba' } })).status).toBe(403);
    expect((await call('PUT', `/api/users/${me.id}`, { cookie, body: { name: 'Ana', email: 'luis2@prueba.test', role: 'admin', active: true } })).status).toBe(403);
    expect((await call('GET', '/api/platform/companies', { cookie })).status).toBe(403);
  });
});

import { beforeEach, describe, expect, it } from 'vitest';
import { createHarness, PASSWORD, type CallOptions } from './harness';

let harness: Awaited<ReturnType<typeof createHarness>>;
let owner: string;
const call = (method: string, path: string, options?: CallOptions) => harness.call(method, path, options);
const login = (email: string, password?: string) => harness.login(email, password);
const addUser = (cookie: string, email: string, role = 'operador') => call('POST', '/api/users', { cookie, body: { name: 'Persona', email, role, password: PASSWORD } });
const tenantOf = async (cookie: string) => (await call('GET', '/api/auth/me', { cookie })).body.company.id as string;
const addCustomer = (cookie: string, tenant: string | undefined, name: string) => call('POST', '/api/customers', { cookie, tenant, body: { name, phone: '0991234567' } });
const customerNames = async (cookie: string) => (await call('GET', '/api/customers', { cookie })).body.map((item: { name: string }) => item.name);

beforeEach(async () => {
  harness = await createHarness();
  owner = harness.owner;
});

describe('usuarios de la empresa', () => {
  it('el administrador crea un usuario que puede entrar a la misma empresa', async () => {
    const created = await addUser(owner, 'Luis@Prueba.test');
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ email: 'luis@prueba.test', role: 'operador', active: true, lastLoginAt: null });
    const session = await login('luis@prueba.test');
    expect(session.status).toBe(200);
    expect((await call('GET', '/api/customers', { cookie: session.cookie })).status).toBe(200);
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
    expect(harness.db.sqlite.prepare('SELECT role FROM memberships').get()).toEqual({ role: 'owner' });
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
    harness.db.sqlite.exec(`INSERT INTO tenants (id, name, slug, status, created_at) VALUES ('t2', 'Otra', 'otra', 'active', 0);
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

  it('el rol de lectura consulta pero no guarda', async () => {
    const tenant = await tenantOf(owner);
    await addUser(owner, 'ver@prueba.test', 'lectura');
    const { cookie } = await login('ver@prueba.test');
    expect((await addCustomer(cookie, tenant, 'X')).status).toBe(403);
    expect(await customerNames(cookie)).toEqual([]);
  });
});

describe('separación entre empresas', () => {
  const COMPANY = { companyName: 'Otra red', name: 'Beto', email: 'beto@prueba.test', password: PASSWORD };
  const NEW_PASSWORD = 'clave-propia-de-beto';
  /** Entra con la contraseña temporal y la cambia, como exige el panel. */
  const enter = async (temporary = PASSWORD, next = NEW_PASSWORD) => {
    const session = await login('beto@prueba.test', temporary);
    expect((await call('POST', '/api/auth/password', { cookie: session.cookie, body: { currentPassword: temporary, newPassword: next } })).status).toBe(204);
    return session;
  };
  const addCompany = (cookie: string, changes: object = {}) => call('POST', '/api/platform/companies', { cookie, body: { ...COMPANY, ...changes } });

  it('cada empresa empieza vacía y solo ve sus datos y sus usuarios', async () => {
    expect((await addCompany(owner)).body).toMatchObject({ name: 'Otra red', active: true, users: 1, adminEmail: 'beto@prueba.test' });
    const session = await enter();
    expect(session.body).toMatchObject({ role: 'admin', platformAdmin: false, company: { name: 'Otra red' } });
    const [mine, theirs] = [await tenantOf(owner), await tenantOf(session.cookie)];
    expect(theirs).not.toBe(mine);
    expect((await addCustomer(owner, mine, 'De Ana')).status).toBe(201);
    expect(await customerNames(session.cookie)).toEqual([]);
    expect((await addCustomer(session.cookie, theirs, 'De Beto')).status).toBe(201);
    expect(await customerNames(owner)).toEqual(['De Ana']);
    expect((await call('GET', '/api/users', { cookie: session.cookie })).body.map((user: { email: string }) => user.email)).toEqual(['beto@prueba.test']);
    expect((await call('GET', '/api/users', { cookie: owner })).body.map((user: { email: string }) => user.email)).toEqual(['ana@prueba.test']);
  });

  it('rechaza peticiones de una pestaña que quedó abierta con otra empresa', async () => {
    await addCompany(owner);
    const { cookie } = await enter();
    const mine = await tenantOf(owner);
    expect((await addCustomer(cookie, mine, 'De Ana')).status).toBe(401);
    expect((await addCustomer(cookie, undefined, 'De Ana')).status).toBe(400);
    expect((await call('GET', '/api/customers', { cookie, tenant: mine })).status).toBe(401);
    expect((await call('POST', '/api/users', { cookie, tenant: mine, body: { name: 'X', email: 'x@prueba.test', role: 'admin', password: PASSWORD } })).status).toBe(401);
    expect(await customerNames(cookie)).toEqual([]);
  });

  it('solo quien administra la plataforma gestiona empresas, y no ve sus registros', async () => {
    const { body: company } = await addCompany(owner);
    const { cookie } = await enter();
    expect((await call('GET', '/api/platform/companies', { cookie })).status).toBe(403);
    expect((await addCompany(cookie, { email: 'otro@prueba.test' })).status).toBe(403);
    expect((await call('PUT', `/api/platform/companies/${company.id}`, { cookie, body: { companyName: 'X', active: true } })).status).toBe(403);
    expect((await addCustomer(cookie, company.id, 'Cliente secreto')).status).toBe(201);
    const list = await call('GET', '/api/platform/companies', { cookie: owner });
    expect(list.body).toHaveLength(2);
    expect(JSON.stringify(list.body)).not.toContain('Cliente secreto');
  });

  it('un correo no puede estar en dos empresas y un alta fallida no deja nada a medias', async () => {
    const repeated = await addCompany(owner, { email: 'ANA@prueba.test' });
    expect(repeated.status).toBe(409);
    expect(repeated.body.fields).toHaveProperty('email');
    expect(Object.keys((await addCompany(owner, { companyName: ' ', password: 'corta' })).body.fields).sort()).toEqual(['companyName', 'password']);
    expect(harness.db.sqlite.prepare('SELECT COUNT(*) AS total FROM tenants').get()).toEqual({ total: 1 });
  });

  it('suspender corta el acceso, conserva los datos y no se aplica a la propia empresa', async () => {
    const { body: company } = await addCompany(owner);
    const { cookie } = await enter();
    await addCustomer(cookie, company.id, 'De Beto');
    const change = (id: string, active: boolean) => call('PUT', `/api/platform/companies/${id}`, { cookie: owner, body: { companyName: 'Otra red', active } });
    expect((await change(company.id, false)).body.active).toBe(false);
    expect((await call('GET', '/api/customers', { cookie })).status).toBe(401);
    const blocked = await login('beto@prueba.test', NEW_PASSWORD);
    expect(blocked.status).toBe(403);
    expect(blocked.body.detail).toContain('suspendido');
    expect((await login('beto@prueba.test', 'equivocada')).status).toBe(401);
    await change(company.id, true);
    expect(await customerNames((await login('beto@prueba.test', NEW_PASSWORD)).cookie)).toEqual(['De Beto']);
    expect((await change(await tenantOf(owner), false)).status).toBe(409);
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

  it('la contraseña temporal solo sirve para cambiarla', async () => {
    await addCompany(owner);
    const { cookie, body } = await login('beto@prueba.test');
    expect(body.mustChangePassword).toBe(true);
    expect((await call('GET', '/api/customers', { cookie })).status).toBe(403);
    expect((await call('GET', '/api/users', { cookie })).status).toBe(403);
    const change = (newPassword: string) => call('POST', '/api/auth/password', { cookie, body: { currentPassword: PASSWORD, newPassword } });
    expect((await change(PASSWORD)).body.fields).toHaveProperty('newPassword');
    expect((await change(NEW_PASSWORD)).status).toBe(204);
    expect((await call('GET', '/api/auth/me', { cookie })).body.mustChangePassword).toBe(false);
    expect((await call('GET', '/api/customers', { cookie })).status).toBe(200);
  });

  it('recuperar el acceso cierra sesiones, obliga a cambiar la contraseña y la empresa lo ve', async () => {
    const { body: company } = await addCompany(owner);
    const { cookie } = await enter();
    const recover = (id: string, session = owner, password = 'temporal-de-prueba') => call('POST', `/api/platform/companies/${id}/password`, { cookie: session, body: { password } });
    for (let attempt = 0; attempt < 5; attempt += 1) await login('beto@prueba.test', 'equivocada');
    expect((await recover(company.id, owner, 'corta')).status).toBe(400);
    expect((await recover(company.id)).status).toBe(204);
    expect((await call('GET', '/api/auth/me', { cookie })).status).toBe(401);
    expect((await login('beto@prueba.test', NEW_PASSWORD)).status).toBe(401);
    const session = await enter('temporal-de-prueba', 'otra-clave-propia-de-beto');
    expect(session.body.mustChangePassword).toBe(true);
    const events = (await call('GET', '/api/users/platform-events', { cookie: session.cookie })).body;
    expect(events.map((event: { action: string }) => event.action)).toEqual(['password_reset', 'created']);
    expect(events[0]).toMatchObject({ actorName: 'Ana', detail: 'beto@prueba.test' });
    expect((await call('GET', '/api/users/platform-events', { cookie: owner })).body).toEqual([]);
    expect((await recover(company.id, session.cookie)).status).toBe(403);
    expect((await recover(await tenantOf(owner))).status).toBe(409);
    expect((await recover('no-existe')).status).toBe(404);
  });

  it('si el dueño ya no está activo, recupera al siguiente administrador y nunca a un operador', async () => {
    const { body: company } = await addCompany(owner);
    const { cookie } = await enter();
    await addUser(cookie, 'operador@prueba.test');
    const { body: second } = await addUser(cookie, 'segunda@prueba.test', 'admin');
    const me = (await call('GET', '/api/auth/me', { cookie })).body;
    const other = (await login('segunda@prueba.test')).cookie;
    expect((await call('PUT', `/api/users/${me.id}`, { cookie: other, body: { name: 'Beto', email: me.email, role: 'admin', active: false } })).status).toBe(200);
    expect((await call('GET', '/api/platform/companies', { cookie: owner })).body.find((item: { id: string }) => item.id === company.id).adminEmail).toBe(second.email);
    await call('POST', `/api/platform/companies/${company.id}/password`, { cookie: owner, body: { password: 'temporal-de-prueba' } });
    expect((await login('segunda@prueba.test', 'temporal-de-prueba')).status).toBe(200);
    expect((await login('operador@prueba.test')).status).toBe(200);
  });
});

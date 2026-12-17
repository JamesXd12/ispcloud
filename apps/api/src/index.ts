import { Hono } from 'hono';
import type { HealthResponse } from '@isp-cloud/shared-types';
import { fieldError, isUniqueError, jsonError, mapRole, sameOrigin, type AppContext, type AppEnv, type Identity } from './http';
import { resources } from './resources';

export type { Env } from './http';

const SESSION_COOKIE = '__Host-isp_session';
const SESSION_SECONDS = 7 * 24 * 60 * 60;
// Máximo que admite PBKDF2 en Workers: por encima, deriveBits falla en producción (workerd local no lo aplica).
const PASSWORD_ITERATIONS = 100_000;

const app = new Hono<AppEnv>();

function base64(bytes: Uint8Array) { return btoa(String.fromCharCode(...bytes)); }
function base64Url(bytes: Uint8Array) { return base64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function fromBase64(value: string) { return Uint8Array.from(atob(value), char => char.charCodeAt(0)); }
function randomToken() { return base64Url(crypto.getRandomValues(new Uint8Array(32))); }
async function sha256(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

async function hashPassword(password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: PASSWORD_ITERATIONS, hash: 'SHA-256' }, key, 256);
  return `pbkdf2-sha256$${PASSWORD_ITERATIONS}$${base64(salt)}$${base64(new Uint8Array(bits))}`;
}

function equalBytes(left: Uint8Array, right: Uint8Array) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) difference |= left[index] ^ right[index];
  return difference === 0;
}

async function verifyPassword(password: string, stored: string | null) {
  const [scheme, iterationsText, saltText, hashText] = stored?.split('$') ?? [];
  const iterations = Number(iterationsText);
  if (scheme !== 'pbkdf2-sha256' || !Number.isInteger(iterations) || iterations !== PASSWORD_ITERATIONS || !saltText || !hashText) {
    await hashPassword(password);
    return false;
  }
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: fromBase64(saltText), iterations, hash: 'SHA-256' }, key, 256);
  return equalBytes(new Uint8Array(bits), fromBase64(hashText));
}

const STORED_ROLES = { admin: 'admin', operador: 'operator', lectura: 'viewer' } as const;
const PASSWORD_HINT = 'Usa entre 12 y 128 caracteres.';
const validPassword = (value: unknown): value is string => typeof value === 'string' && value.length >= 12 && value.length <= 128;
const validEmail = (value: string) => value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

function toAuthUser(row: Record<string, unknown>) {
  return {
    id: String(row.user_id), name: String(row.name), email: String(row.email), role: mapRole(String(row.role)),
    active: Number(row.active) === 1, lastLoginAt: row.last_login_at ? new Date(Number(row.last_login_at) * 1000).toISOString() : null,
    createdAt: new Date(Number(row.created_at) * 1000).toISOString(),
  };
}

/** Usuario de la sesión: además de sus datos, la empresa a la que pertenece. */
const toSessionUser = (row: Record<string, unknown>) => ({
  ...toAuthUser(row), company: { id: String(row.tenant_id), name: String(row.tenant_name) }, platformAdmin: Number(row.platform_admin) === 1,
  mustChangePassword: Number(row.must_change_password) === 1,
});

const companySlug = (name: string) => `${name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'isp'}-${crypto.randomUUID().slice(0, 8)}`;

function setSessionCookie(context: AppContext, token: string) {
  context.header('Set-Cookie', `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_SECONDS}`);
}

function clearSessionCookie(context: AppContext) {
  context.header('Set-Cookie', `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`);
}

function cookieValue(cookie: string | undefined, name: string) {
  return cookie?.split(';').map(part => part.trim()).find(part => part.startsWith(`${name}=`))?.slice(name.length + 1);
}

async function createSession(context: AppContext, userId: string) {
  const token = randomToken();
  const now = Math.floor(Date.now() / 1000);
  const sessionId = crypto.randomUUID();
  await context.env.DB.prepare('INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(sessionId, userId, await sha256(token), now + SESSION_SECONDS, now).run();
  setSessionCookie(context, token);
}

app.get('/api/health', async (context) => {
  try {
    await context.env.DB.prepare('SELECT 1').first();
    const response: HealthResponse = { status: 'ok', service: 'isp-cloud-api', database: 'connected' };
    return context.json(response);
  } catch {
    return context.json({ error: { code: 'DATABASE_UNAVAILABLE', message: 'La base de datos no está disponible.' } }, 503);
  }
});

app.get('/api/auth/setup', async (context) => {
  const count = await context.env.DB.prepare('SELECT COUNT(*) AS total FROM users').first<{ total: number }>();
  return context.json({ setupRequired: Number(count?.total ?? 0) === 0 });
});

app.post('/api/auth/setup', async (context) => {
  if (!sameOrigin(context)) return jsonError(context, 403, 'Origen no permitido.');
  const body = await context.req.json<{ setupToken?: string; name?: string; companyName?: string; email?: string; password?: string }>().catch(() => null);
  const name = body?.name?.trim();
  const companyName = body?.companyName?.trim();
  const email = body?.email?.trim().toLowerCase();
  const password = body?.password ?? '';
  const setupToken = body?.setupToken ?? '';
  if (!name || name.length > 100 || !companyName || companyName.length > 120 || !email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 12 || password.length > 128 || setupToken.length < 32 || setupToken.length > 100) {
    return jsonError(context, 400, 'Completa los datos. La contraseña debe tener al menos 12 caracteres.');
  }
  const now = Math.floor(Date.now() / 1000);
  const tokenHash = await sha256(setupToken);
  const userId = crypto.randomUUID();
  const tenantId = crypto.randomUUID();
  const membershipId = crypto.randomUUID();
  const slug = companySlug(companyName);
  try {
    // Hash before claiming the code, then create the account and consume the code
    // in one atomic D1 batch. A failed write rolls the claim back, so the user can retry.
    const passwordHash = await hashPassword(password);
    const results = await context.env.DB.batch([
      context.env.DB.prepare(`UPDATE setup_tokens SET used_at = ?
        WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?
          AND NOT EXISTS (SELECT 1 FROM users)`).bind(now, tokenHash, now),
      context.env.DB.prepare(`INSERT INTO tenants (id, name, slug, status, created_at)
        SELECT ?, ?, ?, 'active', ? WHERE EXISTS (
          SELECT 1 FROM setup_tokens WHERE token_hash = ? AND used_at = ?
        ) AND NOT EXISTS (SELECT 1 FROM users)`).bind(tenantId, companyName, slug, now, tokenHash, now),
      context.env.DB.prepare(`INSERT INTO users (id, email, name, password_hash, created_at, platform_admin)
        SELECT ?, ?, ?, ?, ?, 1 WHERE EXISTS (
          SELECT 1 FROM setup_tokens WHERE token_hash = ? AND used_at = ?
        ) AND EXISTS (SELECT 1 FROM tenants WHERE id = ?)
          AND NOT EXISTS (SELECT 1 FROM users)`).bind(userId, email, name, passwordHash, now, tokenHash, now, tenantId),
      context.env.DB.prepare(`INSERT INTO memberships (id, tenant_id, user_id, role, created_at)
        SELECT ?, ?, ?, 'owner', ? WHERE EXISTS (SELECT 1 FROM users WHERE id = ?)
          AND EXISTS (SELECT 1 FROM tenants WHERE id = ?)`).bind(membershipId, tenantId, userId, now, userId, tenantId),
    ]);
    if (Number(results[0]?.meta.changes ?? 0) !== 1) {
      return jsonError(context, 401, 'El código ya se usó o venció. Solicita uno nuevo e inténtalo otra vez.');
    }
  } catch {
    return jsonError(context, 409, 'No se pudo completar el registro. El código sigue disponible; revisa los datos e inténtalo otra vez.');
  }
  return context.json({ created: true });
});

app.post('/api/auth/login', async (context) => {
  if (!sameOrigin(context)) return jsonError(context, 403, 'Origen no permitido.');
  const body = await context.req.json<{ email?: string; password?: string }>().catch(() => null);
  const email = body?.email?.trim().toLowerCase() ?? '';
  const password = body?.password ?? '';
  if (!email || !password || email.length > 254 || password.length > 128) return jsonError(context, 401, 'Correo o contraseña incorrectos.');
  const now = Math.floor(Date.now() / 1000);
  const attempt = await context.env.DB.prepare('SELECT attempts, locked_until FROM login_attempts WHERE email = ?').bind(email).first<{ attempts: number; locked_until: number | null }>();
  if (Number(attempt?.locked_until ?? 0) > now) return jsonError(context, 429, 'Demasiados intentos. Espera 15 minutos y vuelve a intentar.');
  const row = await context.env.DB.prepare(`SELECT users.id AS user_id, users.name, users.email, users.password_hash, users.created_at, users.platform_admin, users.must_change_password,
      memberships.role, memberships.active, tenants.id AS tenant_id, tenants.name AS tenant_name, tenants.status AS tenant_status
    FROM users JOIN memberships ON memberships.user_id = users.id
    JOIN tenants ON tenants.id = memberships.tenant_id WHERE users.email = ? LIMIT 1`).bind(email).first<Record<string, unknown>>();
  const valid = await verifyPassword(password, row ? String(row.password_hash) : null);
  if (row && valid && Number(row.active) === 1 && row.tenant_status !== 'active') {
    return jsonError(context, 403, 'El acceso de tu empresa está suspendido. Comunícate con el administrador de la plataforma.');
  }
  if (!row || !valid || Number(row.active) !== 1) {
    const attempts = Number(attempt?.attempts ?? 0) + 1;
    const lockedUntil = attempts >= 5 ? now + 900 : null;
    await context.env.DB.prepare(`INSERT INTO login_attempts (email, attempts, locked_until) VALUES (?, ?, ?)
      ON CONFLICT(email) DO UPDATE SET attempts = excluded.attempts, locked_until = excluded.locked_until`).bind(email, lockedUntil ? 0 : attempts, lockedUntil).run();
    return jsonError(context, lockedUntil ? 429 : 401, lockedUntil ? 'Demasiados intentos. Espera 15 minutos y vuelve a intentar.' : 'Correo o contraseña incorrectos.');
  }
  await context.env.DB.batch([
    context.env.DB.prepare('DELETE FROM login_attempts WHERE email = ?').bind(email),
    context.env.DB.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').bind(now, row.user_id),
  ]);
  await createSession(context, String(row.user_id));
  return context.json(toSessionUser({ ...row, last_login_at: now }));
});

app.use('/api/*', async (context, next) => {
  if (context.req.path === '/api/health' || context.req.path === '/api/auth/setup' || context.req.path === '/api/auth/login') return next();
  const rawToken = cookieValue(context.req.header('Cookie'), SESSION_COOKIE);
  if (!rawToken) return jsonError(context, 401, 'Inicia sesión para continuar.');
  const now = Math.floor(Date.now() / 1000);
  const row = await context.env.DB.prepare(`SELECT sessions.id AS session_id, users.id AS user_id, users.name, users.email, users.created_at, users.last_login_at, users.platform_admin, users.must_change_password,
      memberships.role, memberships.active, tenants.id AS tenant_id, tenants.name AS tenant_name, tenants.status AS tenant_status
    FROM sessions JOIN users ON users.id = sessions.user_id
    JOIN memberships ON memberships.user_id = users.id JOIN tenants ON tenants.id = memberships.tenant_id
    WHERE sessions.token_hash = ? AND sessions.expires_at > ? AND tenants.status = 'active' AND memberships.active = 1 LIMIT 1`).bind(await sha256(rawToken), now).first<Record<string, unknown>>();
  if (!row) return jsonError(context, 401, 'La sesión venció. Inicia sesión otra vez.');
  // Otra pestaña pudo entrar con otra empresa en este navegador: sin esto, la primera leería o guardaría datos en la equivocada.
  const expectedTenant = context.req.header('X-Tenant-Id');
  if (expectedTenant && expectedTenant !== row.tenant_id) {
    return jsonError(context, 401, 'En este navegador se inició sesión con otra empresa. Vuelve a entrar para continuar.');
  }
  // Con una contraseña puesta por la plataforma solo se puede ver la propia sesión, cambiarla o salir.
  if (Number(row.must_change_password) === 1 && !['/api/auth/me', '/api/auth/password', '/api/auth/logout'].includes(context.req.path)) {
    return jsonError(context, 403, 'Cambia tu contraseña para continuar.');
  }
  const identity: Identity = { platformAdmin: Number(row.platform_admin) === 1, userId: String(row.user_id), tenantId: String(row.tenant_id), sessionId: String(row.session_id), role: String(row.role), user: toSessionUser(row) };
  context.set('identity', identity);
  return next();
});

app.get('/api/auth/me', (context) => context.json(context.get('identity').user));

app.post('/api/auth/logout', async (context) => {
  if (!sameOrigin(context)) return jsonError(context, 403, 'Origen no permitido.');
  await context.env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(context.get('identity').sessionId).run();
  clearSessionCookie(context);
  return context.body(null, 204);
});

app.post('/api/auth/password', async (context) => {
  if (!sameOrigin(context)) return jsonError(context, 403, 'Origen no permitido.');
  const body = await context.req.json<{ currentPassword?: string; newPassword?: string }>().catch(() => null);
  const currentPassword = body?.currentPassword ?? '';
  const newPassword = body?.newPassword ?? '';
  if (!validPassword(newPassword)) return fieldError(context, 400, 'La nueva contraseña debe tener entre 12 y 128 caracteres.', { newPassword: PASSWORD_HINT });
  if (newPassword === currentPassword) return fieldError(context, 400, 'La nueva contraseña debe ser distinta de la actual.', { newPassword: 'Usa una distinta de la actual.' });
  const identity = context.get('identity');
  const user = await context.env.DB.prepare('SELECT password_hash FROM users WHERE id = ?').bind(identity.userId).first<{ password_hash: string }>();
  if (!user || !(await verifyPassword(currentPassword, user.password_hash))) {
    // 400 y no 401: el panel interpreta 401 como sesión vencida y sacaría al usuario.
    return fieldError(context, 400, 'La contraseña actual es incorrecta.', { currentPassword: 'No coincide.' });
  }
  await context.env.DB.batch([
    context.env.DB.prepare('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?').bind(await hashPassword(newPassword), identity.userId),
    context.env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND id != ?').bind(identity.userId, identity.sessionId),
  ]);
  return context.body(null, 204);
});

/* ---------- Usuarios de la empresa (solo administradores) ---------- */

const USER_COLUMNS = `users.id AS user_id, users.name, users.email, users.created_at, users.last_login_at, users.platform_admin, memberships.role, memberships.active`;

app.use('/api/users/*', async (context, next) => {
  const { role } = context.get('identity');
  if (mapRole(role) !== 'admin') return jsonError(context, 403, 'Solo un administrador puede gestionar usuarios.');
  if (context.req.method !== 'GET' && !sameOrigin(context)) return jsonError(context, 403, 'Origen no permitido.');
  return next();
});

/** Usuario de la empresa de la sesión; nunca devuelve uno de otra empresa. */
function findUser(context: AppContext, userId: string) {
  return context.env.DB.prepare(`SELECT ${USER_COLUMNS} FROM users JOIN memberships ON memberships.user_id = users.id
    WHERE memberships.tenant_id = ? AND users.id = ?`).bind(context.get('identity').tenantId, userId).first<Record<string, unknown>>();
}

/** Condición SQL: quien ejecuta sigue siendo administrador activo (evita que dos se quiten el acceso a la vez). */
const ACTOR_IS_ADMIN = `EXISTS (SELECT 1 FROM memberships AS actor WHERE actor.tenant_id = ? AND actor.user_id = ?
  AND actor.active = 1 AND actor.role IN ('owner', 'admin'))`;

/** Solo el propio administrador de la plataforma cambia su cuenta: si no, otro administrador de su empresa podría tomar ese acceso. */
const isProtected = (user: Record<string, unknown>, identity: Identity) => Number(user.platform_admin) === 1 && user.user_id !== identity.userId;
const PROTECTED_USER = 'Esta cuenta administra la plataforma: solo esa persona puede cambiarla.';

function readUserInput(body: Record<string, unknown> | null) {
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const role = typeof body?.role === 'string' && Object.hasOwn(STORED_ROLES, body.role) ? STORED_ROLES[body.role as keyof typeof STORED_ROLES] : null;
  const fields: Record<string, string> = {};
  if (!name || name.length > 100) fields.name = 'Escribe un nombre de hasta 100 caracteres.';
  if (!validEmail(email)) fields.email = 'Escribe un correo válido.';
  if (!role) fields.role = 'Elige un rol.';
  return { name, email, role, fields };
}

/** Lo que hizo el administrador de la plataforma sobre esta empresa. */
app.get('/api/users/platform-events', async (context) => {
  const { results } = await context.env.DB.prepare(`SELECT id, action, actor_name, detail, created_at FROM company_events
    WHERE tenant_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 20`).bind(context.get('identity').tenantId).all<Record<string, unknown>>();
  return context.json(results.map(row => ({ id: row.id, action: row.action, actorName: row.actor_name, detail: row.detail, createdAt: new Date(Number(row.created_at) * 1000).toISOString() })));
});

app.get('/api/users', async (context) => {
  const { results } = await context.env.DB.prepare(`SELECT ${USER_COLUMNS} FROM users JOIN memberships ON memberships.user_id = users.id
    WHERE memberships.tenant_id = ? ORDER BY users.name COLLATE NOCASE`).bind(context.get('identity').tenantId).all<Record<string, unknown>>();
  return context.json(results.map(toAuthUser));
});

app.post('/api/users', async (context) => {
  const body = await context.req.json<Record<string, unknown>>().catch(() => null);
  const { name, email, role, fields } = readUserInput(body);
  const password = body?.password;
  if (!validPassword(password)) fields.password = PASSWORD_HINT;
  if (Object.keys(fields).length || !validPassword(password)) return fieldError(context, 400, 'Revisa los datos del usuario.', fields);
  const identity = context.get('identity');
  const userId = crypto.randomUUID();
  const now = Math.floor(Date.now() / 1000);
  const passwordHash = await hashPassword(password);
  try {
    await context.env.DB.batch([
      context.env.DB.prepare(`INSERT INTO users (id, email, name, password_hash, created_at) SELECT ?, ?, ?, ?, ? WHERE ${ACTOR_IS_ADMIN}`)
        .bind(userId, email, name, passwordHash, now, identity.tenantId, identity.userId),
      context.env.DB.prepare(`INSERT INTO memberships (id, tenant_id, user_id, role, active, created_at)
        SELECT ?, ?, ?, ?, 1, ? WHERE EXISTS (SELECT 1 FROM users WHERE id = ?)`).bind(crypto.randomUUID(), identity.tenantId, userId, role, now, userId),
    ]);
  } catch (error) {
    if (isUniqueError(error)) return fieldError(context, 409, 'Ya existe un usuario con ese correo.', { email: 'Correo ya registrado.' });
    throw error;
  }
  const created = await findUser(context, userId);
  return created ? context.json(toAuthUser(created), 201) : jsonError(context, 403, 'Ya no tienes permiso para gestionar usuarios.');
});

app.put('/api/users/:id', async (context) => {
  const body = await context.req.json<Record<string, unknown>>().catch(() => null);
  const { name, email, role, fields } = readUserInput(body);
  if (typeof body?.active !== 'boolean') fields.active = 'Indica si está activo.';
  if (Object.keys(fields).length || !role) return fieldError(context, 400, 'Revisa los datos del usuario.', fields);
  const identity = context.get('identity');
  const current = await findUser(context, context.req.param('id'));
  if (!current) return jsonError(context, 404, 'Usuario no encontrado.');
  if (isProtected(current, identity)) return jsonError(context, 403, PROTECTED_USER);
  const userId = String(current.user_id);
  const active = body?.active === true;
  const sameRole = mapRole(String(current.role)) === mapRole(role);
  if (userId === identity.userId && (!active || !sameRole)) {
    return jsonError(context, 409, 'No puedes desactivarte ni cambiar tu propio rol. Pídeselo a otro administrador.');
  }
  // El panel muestra al dueño como administrador: si el rol no cambia, se conserva el guardado.
  const storedRole = sameRole ? String(current.role) : role;
  const actor = [identity.tenantId, identity.userId];
  try {
    const statements = [
      context.env.DB.prepare(`UPDATE users SET name = ?, email = ? WHERE id = ? AND ${ACTOR_IS_ADMIN}`).bind(name, email, userId, ...actor),
      context.env.DB.prepare(`UPDATE memberships SET role = ?, active = ? WHERE tenant_id = ? AND user_id = ? AND ${ACTOR_IS_ADMIN}`)
        .bind(storedRole, active ? 1 : 0, identity.tenantId, userId, ...actor),
    ];
    if (!active) statements.push(context.env.DB.prepare(`DELETE FROM sessions WHERE user_id = ? AND ${ACTOR_IS_ADMIN}`).bind(userId, ...actor));
    const results = await context.env.DB.batch(statements);
    if (Number(results[1]?.meta.changes ?? 0) !== 1) return jsonError(context, 403, 'Ya no tienes permiso para gestionar usuarios.');
  } catch (error) {
    if (isUniqueError(error)) return fieldError(context, 409, 'Ya existe un usuario con ese correo.', { email: 'Correo ya registrado.' });
    throw error;
  }
  return context.json(toAuthUser({ ...current, name, email, role: storedRole, active: active ? 1 : 0 }));
});

/** Contraseña asignada por un administrador: cierra las sesiones de esa persona y quita el bloqueo por intentos. */
app.post('/api/users/:id/password', async (context) => {
  const body = await context.req.json<{ password?: unknown }>().catch(() => null);
  const password = body?.password;
  if (!validPassword(password)) return fieldError(context, 400, 'Revisa la contraseña.', { password: PASSWORD_HINT });
  const user = await findUser(context, context.req.param('id'));
  if (!user) return jsonError(context, 404, 'Usuario no encontrado.');
  const identity = context.get('identity');
  if (isProtected(user, identity)) return jsonError(context, 403, PROTECTED_USER);
  const actor = [identity.tenantId, identity.userId];
  const results = await context.env.DB.batch([
    context.env.DB.prepare(`UPDATE users SET password_hash = ? WHERE id = ? AND ${ACTOR_IS_ADMIN}`).bind(await hashPassword(password), user.user_id, ...actor),
    context.env.DB.prepare(`DELETE FROM sessions WHERE user_id = ? AND ${ACTOR_IS_ADMIN}`).bind(user.user_id, ...actor),
    context.env.DB.prepare(`DELETE FROM login_attempts WHERE email = ? AND ${ACTOR_IS_ADMIN}`).bind(user.email, ...actor),
  ]);
  if (Number(results[0]?.meta.changes ?? 0) !== 1) return jsonError(context, 403, 'Ya no tienes permiso para gestionar usuarios.');
  return context.body(null, 204);
});

/* ---------- Empresas (solo quien administra la plataforma) ---------- */

app.use('/api/platform/*', async (context, next) => {
  if (!context.get('identity').platformAdmin) return jsonError(context, 403, 'Solo el administrador de la plataforma puede gestionar empresas.');
  if (context.req.method !== 'GET' && !sameOrigin(context)) return jsonError(context, 403, 'Origen no permitido.');
  return next();
});

type CompanyAction = 'created' | 'suspended' | 'reactivated' | 'password_reset';

/** Deja constancia de una acción de la plataforma; va en la misma operación que el cambio. */
const companyEvent = (context: AppContext, tenantId: string, action: CompanyAction, detail: string | null = null) =>
  context.env.DB.prepare('INSERT INTO company_events (id, tenant_id, action, actor_name, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), tenantId, action, context.get('identity').user.name, detail, Math.floor(Date.now() / 1000));

/** Administrador principal de una empresa: el dueño o, si ya no está activo, su administrador más antiguo. */
const MAIN_ADMIN = `SELECT users.id, users.name, users.email FROM users JOIN memberships ON memberships.user_id = users.id
  WHERE memberships.tenant_id = tenants.id AND memberships.active = 1 AND memberships.role IN ('owner', 'admin')
  ORDER BY memberships.role = 'owner' DESC, memberships.created_at LIMIT 1`;

/** Datos de la cuenta de cada empresa. Nunca incluye sus clientes, cobros ni otros registros. */
const COMPANY_QUERY = `SELECT tenants.id, tenants.name, tenants.status, tenants.created_at,
    (SELECT COUNT(*) FROM memberships WHERE memberships.tenant_id = tenants.id AND memberships.active = 1) AS users,
    (SELECT email FROM (${MAIN_ADMIN})) AS admin_email,
    (SELECT MAX(users.last_login_at) FROM users JOIN memberships ON memberships.user_id = users.id WHERE memberships.tenant_id = tenants.id) AS last_login_at
  FROM tenants`;

const toCompany = (row: Record<string, unknown>) => ({
  id: String(row.id), name: String(row.name), active: row.status === 'active', users: Number(row.users), adminEmail: row.admin_email ? String(row.admin_email) : null,
  lastLoginAt: row.last_login_at ? new Date(Number(row.last_login_at) * 1000).toISOString() : null,
  createdAt: new Date(Number(row.created_at) * 1000).toISOString(),
});

const findCompany = (context: AppContext, id: string) => context.env.DB.prepare(`${COMPANY_QUERY} WHERE tenants.id = ?`).bind(id).first<Record<string, unknown>>();

function readCompanyName(body: Record<string, unknown> | null) {
  const companyName = typeof body?.companyName === 'string' ? body.companyName.trim() : '';
  return { companyName, fields: (!companyName || companyName.length > 120 ? { companyName: 'Escribe un nombre de hasta 120 caracteres.' } : {}) as Record<string, string> };
}

app.get('/api/platform/companies', async (context) => {
  const { results } = await context.env.DB.prepare(`${COMPANY_QUERY} ORDER BY tenants.name COLLATE NOCASE`).all<Record<string, unknown>>();
  return context.json(results.map(toCompany));
});

/** Crea la empresa vacía y su primer administrador, todo o nada. */
app.post('/api/platform/companies', async (context) => {
  const body = await context.req.json<Record<string, unknown>>().catch(() => null);
  const { companyName, fields } = readCompanyName(body);
  const admin = readUserInput({ ...body, role: 'admin' });
  Object.assign(fields, admin.fields);
  const password = body?.password;
  if (!validPassword(password)) fields.password = PASSWORD_HINT;
  if (Object.keys(fields).length || !validPassword(password)) return fieldError(context, 400, 'Revisa los datos de la empresa.', fields);
  const now = Math.floor(Date.now() / 1000);
  const tenantId = crypto.randomUUID();
  const userId = crypto.randomUUID();
  const passwordHash = await hashPassword(password);
  const { DB } = context.env;
  try {
    await DB.batch([
      DB.prepare("INSERT INTO tenants (id, name, slug, status, created_at) VALUES (?, ?, ?, 'active', ?)").bind(tenantId, companyName, companySlug(companyName), now),
      DB.prepare('INSERT INTO users (id, email, name, password_hash, created_at, must_change_password) VALUES (?, ?, ?, ?, ?, 1)').bind(userId, admin.email, admin.name, passwordHash, now),
      DB.prepare("INSERT INTO memberships (id, tenant_id, user_id, role, created_at) VALUES (?, ?, ?, 'owner', ?)").bind(crypto.randomUUID(), tenantId, userId, now),
      companyEvent(context, tenantId, 'created'),
    ]);
  } catch (error) {
    if (isUniqueError(error)) return fieldError(context, 409, 'Ya existe un usuario con ese correo.', { email: 'Correo ya registrado.' });
    throw error;
  }
  return context.json(toCompany((await findCompany(context, tenantId))!), 201);
});

/** Cambia el nombre o suspende el acceso. Suspender cierra las sesiones y conserva los datos. */
app.put('/api/platform/companies/:id', async (context) => {
  const body = await context.req.json<Record<string, unknown>>().catch(() => null);
  const { companyName, fields } = readCompanyName(body);
  const active = body?.active;
  if (typeof active !== 'boolean') fields.active = 'Indica si está activa.';
  if (Object.keys(fields).length) return fieldError(context, 400, 'Revisa los datos de la empresa.', fields);
  const id = context.req.param('id');
  if (!active && id === context.get('identity').tenantId) return jsonError(context, 409, 'No puedes suspender tu propia empresa.');
  const current = await findCompany(context, id);
  if (!current) return jsonError(context, 404, 'Empresa no encontrada.');
  const { DB } = context.env;
  const statements = [DB.prepare('UPDATE tenants SET name = ?, status = ? WHERE id = ?').bind(companyName, active ? 'active' : 'suspended', id)];
  if (!active) statements.push(DB.prepare('DELETE FROM sessions WHERE user_id IN (SELECT user_id FROM memberships WHERE tenant_id = ?)').bind(id));
  if (active !== (current.status === 'active')) statements.push(companyEvent(context, id, active ? 'reactivated' : 'suspended'));
  await DB.batch(statements);
  return context.json(toCompany((await findCompany(context, id))!));
});

/**
 * Contraseña temporal para el administrador principal de una empresa que perdió el acceso.
 * Cierra sus sesiones, lo obliga a cambiarla al entrar y queda registrado a la vista de la empresa.
 */
app.post('/api/platform/companies/:id/password', async (context) => {
  const body = await context.req.json<{ password?: unknown }>().catch(() => null);
  const password = body?.password;
  if (!validPassword(password)) return fieldError(context, 400, 'Revisa la contraseña.', { password: PASSWORD_HINT });
  const id = context.req.param('id');
  if (id === context.get('identity').tenantId) return jsonError(context, 409, 'Para tu empresa usa Configuración → Usuarios o Mi cuenta.');
  const { DB } = context.env;
  const admin = await DB.prepare(`SELECT main.* FROM tenants JOIN users AS main ON main.id = (SELECT id FROM (${MAIN_ADMIN})) WHERE tenants.id = ?`).bind(id).first<Record<string, unknown>>();
  if (!admin) return jsonError(context, 404, 'No se encontró un administrador activo en esa empresa.');
  await DB.batch([
    DB.prepare('UPDATE users SET password_hash = ?, must_change_password = 1 WHERE id = ?').bind(await hashPassword(password), admin.id),
    DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(admin.id),
    DB.prepare('DELETE FROM login_attempts WHERE email = ?').bind(admin.email),
    companyEvent(context, id, 'password_reset', String(admin.email)),
  ]);
  return context.body(null, 204);
});

app.route('/api', resources);

app.all('/api/*', (context) => jsonError(context, 404, 'Ruta no encontrada.'));
app.notFound((context) => context.req.path.startsWith('/api/')
  ? jsonError(context, 404, 'Ruta no encontrada.')
  : context.env.ASSETS.fetch(context.req.raw));

export default app;

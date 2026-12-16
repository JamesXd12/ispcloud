import { Hono, type Context } from 'hono';
import type { HealthResponse } from '@isp-cloud/shared-types';

const SESSION_COOKIE = '__Host-isp_session';
const SESSION_SECONDS = 7 * 24 * 60 * 60;
// Máximo que admite PBKDF2 en Workers: por encima, deriveBits falla en producción (workerd local no lo aplica).
const PASSWORD_ITERATIONS = 100_000;
const APP_DATA_KEYS = ['customers', 'services', 'invoices', 'payments', 'plans', 'tasks', 'cutEvents', 'networkDevices', 'expenses', 'cashClosures', 'customerNotes', 'attachments', 'customerActivity'];

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
}

interface Identity { userId: string; tenantId: string; sessionId: string; user: Record<string, unknown>; role: string }
const app = new Hono<{ Bindings: Env; Variables: { identity: Identity } }>();
type AppContext = Context<{ Bindings: Env; Variables: { identity: Identity } }>;
const jsonError = (context: AppContext, status: 400 | 401 | 403 | 404 | 409 | 413 | 429 | 500, detail: string) => context.json({ detail }, status);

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

function mapRole(role: string): 'admin' | 'operador' | 'lectura' {
  return role === 'owner' || role === 'admin' ? 'admin' : role === 'operator' ? 'operador' : 'lectura';
}

function toAuthUser(row: Record<string, unknown>) {
  return {
    id: String(row.user_id), name: String(row.name), email: String(row.email), role: mapRole(String(row.role)),
    active: row.tenant_status === 'active', lastLoginAt: row.last_login_at ? new Date(Number(row.last_login_at) * 1000).toISOString() : null,
    createdAt: new Date(Number(row.created_at) * 1000).toISOString(),
  };
}

function setSessionCookie(context: AppContext, token: string) {
  context.header('Set-Cookie', `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_SECONDS}`);
}

function clearSessionCookie(context: AppContext) {
  context.header('Set-Cookie', `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`);
}

function cookieValue(cookie: string | undefined, name: string) {
  return cookie?.split(';').map(part => part.trim()).find(part => part.startsWith(`${name}=`))?.slice(name.length + 1);
}

function sameOrigin(context: AppContext) {
  const origin = context.req.header('Origin');
  return Boolean(origin && origin === new URL(context.req.url).origin);
}

async function createSession(context: AppContext, userId: string) {
  const token = randomToken();
  const now = Math.floor(Date.now() / 1000);
  const sessionId = crypto.randomUUID();
  await context.env.DB.prepare('INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(sessionId, userId, await sha256(token), now + SESSION_SECONDS, now).run();
  setSessionCookie(context, token);
}

const emptyAppData = {
  customers: [], services: [], invoices: [], payments: [], plans: [], tasks: [], cutEvents: [], networkDevices: [],
  expenses: [], cashClosures: [], customerNotes: [], attachments: [], customerActivity: [],
};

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
  const slug = `${companyName.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'isp'}-${crypto.randomUUID().slice(0, 8)}`;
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
      context.env.DB.prepare(`INSERT INTO users (id, email, name, password_hash, created_at)
        SELECT ?, ?, ?, ?, ? WHERE EXISTS (
          SELECT 1 FROM setup_tokens WHERE token_hash = ? AND used_at = ?
        ) AND EXISTS (SELECT 1 FROM tenants WHERE id = ?)
          AND NOT EXISTS (SELECT 1 FROM users)`).bind(userId, email, name, passwordHash, now, tokenHash, now, tenantId),
      context.env.DB.prepare(`INSERT INTO memberships (id, tenant_id, user_id, role, created_at)
        SELECT ?, ?, ?, 'owner', ? WHERE EXISTS (SELECT 1 FROM users WHERE id = ?)
          AND EXISTS (SELECT 1 FROM tenants WHERE id = ?)`).bind(membershipId, tenantId, userId, now, userId, tenantId),
      context.env.DB.prepare(`INSERT INTO tenant_app_data (tenant_id, payload, updated_at)
        SELECT ?, ?, ? WHERE EXISTS (SELECT 1 FROM memberships WHERE tenant_id = ? AND user_id = ?)`)
        .bind(tenantId, JSON.stringify(emptyAppData), now, tenantId, userId),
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
  const row = await context.env.DB.prepare(`SELECT users.id AS user_id, users.name, users.email, users.password_hash, users.created_at,
      memberships.role, tenants.id AS tenant_id, tenants.status AS tenant_status
    FROM users JOIN memberships ON memberships.user_id = users.id
    JOIN tenants ON tenants.id = memberships.tenant_id WHERE users.email = ? LIMIT 1`).bind(email).first<Record<string, unknown>>();
  const valid = await verifyPassword(password, row ? String(row.password_hash) : null);
  if (!row || !valid || row.tenant_status !== 'active') {
    const attempts = Number(attempt?.attempts ?? 0) + 1;
    const lockedUntil = attempts >= 5 ? now + 900 : null;
    await context.env.DB.prepare(`INSERT INTO login_attempts (email, attempts, locked_until) VALUES (?, ?, ?)
      ON CONFLICT(email) DO UPDATE SET attempts = excluded.attempts, locked_until = excluded.locked_until`).bind(email, lockedUntil ? 0 : attempts, lockedUntil).run();
    return jsonError(context, lockedUntil ? 429 : 401, lockedUntil ? 'Demasiados intentos. Espera 15 minutos y vuelve a intentar.' : 'Correo o contraseña incorrectos.');
  }
  await context.env.DB.prepare('DELETE FROM login_attempts WHERE email = ?').bind(email).run();
  await createSession(context, String(row.user_id));
  return context.json(toAuthUser({ ...row, last_login_at: now }));
});

app.use('/api/*', async (context, next) => {
  if (context.req.path === '/api/health' || context.req.path === '/api/auth/setup' || context.req.path === '/api/auth/login') return next();
  const rawToken = cookieValue(context.req.header('Cookie'), SESSION_COOKIE);
  if (!rawToken) return jsonError(context, 401, 'Inicia sesión para continuar.');
  const now = Math.floor(Date.now() / 1000);
  const row = await context.env.DB.prepare(`SELECT sessions.id AS session_id, users.id AS user_id, users.name, users.email, users.created_at,
      memberships.role, tenants.id AS tenant_id, tenants.status AS tenant_status
    FROM sessions JOIN users ON users.id = sessions.user_id
    JOIN memberships ON memberships.user_id = users.id JOIN tenants ON tenants.id = memberships.tenant_id
    WHERE sessions.token_hash = ? AND sessions.expires_at > ? AND tenants.status = 'active' LIMIT 1`).bind(await sha256(rawToken), now).first<Record<string, unknown>>();
  if (!row) return jsonError(context, 401, 'La sesión venció. Inicia sesión otra vez.');
  const identity: Identity = { userId: String(row.user_id), tenantId: String(row.tenant_id), sessionId: String(row.session_id), role: String(row.role), user: toAuthUser({ ...row, last_login_at: null }) };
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
  if (newPassword.length < 12 || newPassword.length > 128) return jsonError(context, 400, 'La nueva contraseña debe tener entre 12 y 128 caracteres.');
  const identity = context.get('identity');
  const user = await context.env.DB.prepare('SELECT password_hash FROM users WHERE id = ?').bind(identity.userId).first<{ password_hash: string }>();
  if (!user || !(await verifyPassword(currentPassword, user.password_hash))) return jsonError(context, 401, 'La contraseña actual es incorrecta.');
  await context.env.DB.batch([
    context.env.DB.prepare('UPDATE users SET password_hash = ? WHERE id = ?').bind(await hashPassword(newPassword), identity.userId),
    context.env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND id != ?').bind(identity.userId, identity.sessionId),
  ]);
  return context.body(null, 204);
});

app.get('/api/monitoring/status', (context) => context.json({ running: false, lastCycleAt: null, startedAt: null, intervalSeconds: null, devicesChecked: 0, cycleDurationMs: null, probeMethod: null, lastError: null }));
app.get('/api/monitoring/overview', (context) => context.json({ overall: 'unknown', monitored: 0, online: 0, degraded: 0, offline: 0, unknown: 0, availability24h: null, avgLatencyMs: null, avgLossPct: null, alerts: [], recentEvents: [] }));
app.get('/api/monitoring/states', (context) => context.json([]));
app.get('/api/events', (context) => context.json([]));

app.get('/api/app-data', async (context) => {
  const { tenantId } = context.get('identity');
  const row = await context.env.DB.prepare('SELECT payload FROM tenant_app_data WHERE tenant_id = ?').bind(tenantId).first<{ payload: string }>();
  if (!row) return context.json(emptyAppData);
  try { return context.json(JSON.parse(row.payload)); }
  catch { return jsonError(context, 500, 'Los datos de esta empresa no se pudieron leer.'); }
});

app.put('/api/app-data', async (context) => {
  if (!sameOrigin(context)) return jsonError(context, 403, 'Origen no permitido.');
  const identity = context.get('identity');
  if (identity.role === 'viewer') return jsonError(context, 403, 'Tu rol no permite guardar cambios.');
  if (Number(context.req.header('Content-Length') ?? 0) > 900_000) return jsonError(context, 413, 'Los datos exceden el límite de almacenamiento inicial.');
  const body = await context.req.json<Record<string, unknown>>().catch(() => null);
  if (!body || !APP_DATA_KEYS.every(key => Array.isArray(body[key])) || Object.keys(body).some(key => !APP_DATA_KEYS.includes(key))) {
    return jsonError(context, 400, 'El formato de datos no es válido.');
  }
  const payload = JSON.stringify(body);
  if (new TextEncoder().encode(payload).byteLength > 800_000) return jsonError(context, 413, 'Los datos exceden el límite de almacenamiento inicial.');
  const now = Math.floor(Date.now() / 1000);
  await context.env.DB.prepare(`INSERT INTO tenant_app_data (tenant_id, payload, updated_at) VALUES (?, ?, ?)
    ON CONFLICT(tenant_id) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at`).bind(identity.tenantId, payload, now).run();
  return context.body(null, 204);
});

app.all('/api/*', (context) => jsonError(context, 404, 'Ruta no encontrada.'));
app.notFound((context) => context.req.path.startsWith('/api/')
  ? jsonError(context, 404, 'Ruta no encontrada.')
  : context.env.ASSETS.fetch(context.req.raw));

export default app;

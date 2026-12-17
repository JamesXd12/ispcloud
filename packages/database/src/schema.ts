import { foreignKey, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

const id = () => text('id').primaryKey();
const createdAt = () => integer('created_at', { mode: 'timestamp' }).notNull();

export const tenants = sqliteTable('tenants', {
  id: id(), name: text('name').notNull(), slug: text('slug').notNull().unique(),
  status: text('status', { enum: ['active', 'suspended'] }).notNull().default('active'),
  createdAt: createdAt(),
});

export const users = sqliteTable('users', {
  id: id(), email: text('email').notNull().unique(), name: text('name').notNull(),
  passwordHash: text('password_hash').notNull(), createdAt: createdAt(),
  lastLoginAt: integer('last_login_at', { mode: 'timestamp' }),
  /** Administra las empresas de la plataforma (alta y suspensión); no da acceso a los datos de otras empresas. */
  platformAdmin: integer('platform_admin', { mode: 'boolean' }).notNull().default(false),
});

export const memberships = sqliteTable('memberships', {
  id: id(), tenantId: text('tenant_id').notNull().references(() => tenants.id),
  userId: text('user_id').notNull().references(() => users.id),
  role: text('role', { enum: ['owner', 'admin', 'operator', 'viewer'] }).notNull(),
  /** Un usuario no se borra: se desactiva y deja de poder entrar. */
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
  createdAt: createdAt(),
}, (table) => [
  uniqueIndex('memberships_tenant_user_unique').on(table.tenantId, table.userId),
  // Un usuario pertenece a una sola empresa: la sesión nunca es ambigua.
  uniqueIndex('memberships_user_unique').on(table.userId),
]);

export const sessions = sqliteTable('sessions', {
  id: id(), userId: text('user_id').notNull().references(() => users.id),
  tokenHash: text('token_hash').notNull().unique(), expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
  createdAt: createdAt(),
});

export const networkSites = sqliteTable('network_sites', {
  id: id(), tenantId: text('tenant_id').notNull().references(() => tenants.id),
  name: text('name').notNull(), address: text('address'), createdAt: createdAt(),
}, (table) => [uniqueIndex('network_sites_tenant_id_id_unique').on(table.tenantId, table.id)]);

export const devices = sqliteTable('devices', {
  id: id(), tenantId: text('tenant_id').notNull().references(() => tenants.id),
  siteId: text('site_id').notNull(), name: text('name').notNull(), hostname: text('hostname'),
  type: text('type').notNull(), createdAt: createdAt(),
}, (table) => [
  uniqueIndex('devices_tenant_id_id_unique').on(table.tenantId, table.id),
  foreignKey({
    columns: [table.tenantId, table.siteId],
    foreignColumns: [networkSites.tenantId, networkSites.id],
    name: 'devices_tenant_site_fk',
  }),
]);

export const agents = sqliteTable('agents', {
  id: id(), tenantId: text('tenant_id').notNull().references(() => tenants.id),
  name: text('name').notNull(), tokenHash: text('token_hash').notNull().unique(),
  revokedAt: integer('revoked_at', { mode: 'timestamp' }), lastSeenAt: integer('last_seen_at', { mode: 'timestamp' }),
  createdAt: createdAt(),
}, (table) => [uniqueIndex('agents_tenant_id_id_unique').on(table.tenantId, table.id)]);

export const setupTokens = sqliteTable('setup_tokens', {
  id: id(), tokenHash: text('token_hash').notNull().unique(), expiresAt: integer('expires_at').notNull(),
  usedAt: integer('used_at'), createdAt: integer('created_at').notNull(),
});

export const loginAttempts = sqliteTable('login_attempts', {
  email: text('email').primaryKey(), attempts: integer('attempts').notNull().default(0), lockedUntil: integer('locked_until'),
});

export const tenantAppData = sqliteTable('tenant_app_data', {
  tenantId: text('tenant_id').primaryKey().references(() => tenants.id, { onDelete: 'cascade' }),
  payload: text('payload').notNull(), updatedAt: integer('updated_at').notNull(),
  /** Aumenta con cada guardado: detecta cambios hechos a la vez por otro usuario. */
  version: integer('version').notNull().default(0),
});

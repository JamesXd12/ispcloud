import { sql } from 'drizzle-orm';
import { check, foreignKey, index, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

const id = () => text('id').primaryKey();
const createdAt = () => integer('created_at', { mode: 'timestamp' }).notNull();

export const tenants = sqliteTable('tenants', {
  id: id(), name: text('name').notNull(), slug: text('slug').notNull().unique(),
  status: text('status', { enum: ['active', 'suspended'] }).notNull().default('active'),
  phone: text('phone'), address: text('address'), taxId: text('tax_id'),
  createdAt: createdAt(),
});

export const users = sqliteTable('users', {
  id: id(), email: text('email').notNull().unique(), name: text('name').notNull(),
  passwordHash: text('password_hash').notNull(), createdAt: createdAt(),
  lastLoginAt: integer('last_login_at', { mode: 'timestamp' }),
  /** Administra las empresas de la plataforma (alta y suspensión); no da acceso a los datos de otras empresas. */
  platformAdmin: integer('platform_admin', { mode: 'boolean' }).notNull().default(false),
  /** La contraseña la puso el administrador de la plataforma: solo sirve para entrar y cambiarla. */
  mustChangePassword: integer('must_change_password', { mode: 'boolean' }).notNull().default(false),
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

/* ---------- Negocio del ISP ----------
 * La clave incluye la empresa y las relaciones también: la base impide enlazar registros de empresas distintas.
 * Los montos se guardan en centavos. */

const tenantId = () => text('tenant_id').notNull().references(() => tenants.id);
const seconds = () => integer('created_at').notNull();

export const plans = sqliteTable('plans', {
  tenantId: tenantId(), id: text('id').notNull(), name: text('name').notNull(), downMbps: real('down_mbps').notNull(), upMbps: real('up_mbps').notNull(),
  priceCents: integer('price_cents').notNull(), createdAt: seconds(),
}, (table) => [primaryKey({ columns: [table.tenantId, table.id] })]);

export const customers = sqliteTable('customers', {
  tenantId: tenantId(), id: text('id').notNull(), code: text('code').notNull(), name: text('name').notNull(), phone: text('phone').notNull(),
  address: text('address'), reference: text('reference'), lat: real('lat'), lng: real('lng'), planId: text('plan_id'),
  cutDay: integer('cut_day').notNull().default(5), status: text('status', { enum: ['activo', 'cortado'] }).notNull().default('activo'),
  cutAt: text('cut_at'), notes: text('notes'), createdAt: seconds(),
}, (table) => [
  primaryKey({ columns: [table.tenantId, table.id] }),
  foreignKey({ columns: [table.tenantId, table.planId], foreignColumns: [plans.tenantId, plans.id] }),
  index('customers_tenant_status').on(table.tenantId, table.status), index('customers_tenant_plan').on(table.tenantId, table.planId),
  check('customers_status_check', sql`${table.status} IN ('activo', 'cortado')`), check('customers_cut_day_check', sql`${table.cutDay} BETWEEN 1 AND 31`),
]);

export const invoices = sqliteTable('invoices', {
  tenantId: text('tenant_id').notNull(), id: text('id').notNull(), customerId: text('customer_id').notNull(), period: text('period').notNull(),
  /** Vacío = mensualidad. */
  concept: text('concept'), amountCents: integer('amount_cents').notNull(),
  /** Suma de sus pagos, actualizada en la misma operación: permite leer solo las facturas con saldo. */
  paidCents: integer('paid_cents').notNull().default(0), dueDate: text('due_date').notNull(), createdAt: seconds(),
}, (table) => [
  primaryKey({ columns: [table.tenantId, table.id] }),
  foreignKey({ columns: [table.tenantId, table.customerId], foreignColumns: [customers.tenantId, customers.id] }),
  uniqueIndex('invoices_monthly_unique').on(table.tenantId, table.customerId, table.period).where(sql`${table.concept} IS NULL`),
  index('invoices_tenant_customer').on(table.tenantId, table.customerId), index('invoices_tenant_period').on(table.tenantId, table.period),
  index('invoices_open').on(table.tenantId, table.customerId, table.dueDate).where(sql`${table.paidCents} < ${table.amountCents}`),
  check('invoices_amount_check', sql`${table.amountCents} > 0 AND ${table.paidCents} BETWEEN 0 AND ${table.amountCents}`),
]);

export const payments = sqliteTable('payments', {
  tenantId: text('tenant_id').notNull(), id: text('id').notNull(),
  /** Un cobro puede repartirse entre varias facturas; evita registrarlo dos veces si se reintenta. */
  receiptId: text('receipt_id').notNull(), customerId: text('customer_id').notNull(), invoiceId: text('invoice_id').notNull(),
  amountCents: integer('amount_cents').notNull(), method: text('method').notNull(), date: text('date').notNull(), userName: text('user_name'), createdAt: seconds(),
}, (table) => [
  primaryKey({ columns: [table.tenantId, table.id] }),
  foreignKey({ columns: [table.tenantId, table.customerId], foreignColumns: [customers.tenantId, customers.id] }),
  foreignKey({ columns: [table.tenantId, table.invoiceId], foreignColumns: [invoices.tenantId, invoices.id] }),
  index('payments_tenant_date').on(table.tenantId, table.date), index('payments_tenant_invoice').on(table.tenantId, table.invoiceId),
  index('payments_tenant_customer').on(table.tenantId, table.customerId), index('payments_tenant_receipt').on(table.tenantId, table.receiptId),
  check('payments_amount_check', sql`${table.amountCents} > 0`),
]);

export const tasks = sqliteTable('tasks', {
  tenantId: tenantId(), id: text('id').notNull(), customerId: text('customer_id'), kind: text('kind', { enum: ['instalacion', 'soporte', 'otra'] }).notNull(),
  title: text('title').notNull(), description: text('description'), status: text('status', { enum: ['pendiente', 'en_proceso', 'completada'] }).notNull().default('pendiente'),
  dueDate: text('due_date').notNull(), assignee: text('assignee'), completedAt: text('completed_at'), createdAt: seconds(),
}, (table) => [
  primaryKey({ columns: [table.tenantId, table.id] }),
  foreignKey({ columns: [table.tenantId, table.customerId], foreignColumns: [customers.tenantId, customers.id] }),
  index('tasks_tenant_status_due').on(table.tenantId, table.status, table.dueDate), index('tasks_tenant_customer').on(table.tenantId, table.customerId),
  check('tasks_status_check', sql`${table.status} IN ('pendiente', 'en_proceso', 'completada')`), check('tasks_kind_check', sql`${table.kind} IN ('instalacion', 'soporte', 'otra')`),
]);

export const setupTokens = sqliteTable('setup_tokens', {
  id: id(), tokenHash: text('token_hash').notNull().unique(), expiresAt: integer('expires_at').notNull(),
  usedAt: integer('used_at'), createdAt: integer('created_at').notNull(),
});

export const loginAttempts = sqliteTable('login_attempts', {
  email: text('email').primaryKey(), attempts: integer('attempts').notNull().default(0), lockedUntil: integer('locked_until'),
});

/** Lo que hizo el administrador de la plataforma sobre una empresa; sus administradores pueden verlo. */
export const companyEvents = sqliteTable('company_events', {
  id: id(), tenantId: text('tenant_id').notNull().references(() => tenants.id),
  action: text('action', { enum: ['created', 'suspended', 'reactivated', 'password_reset'] }).notNull(),
  actorName: text('actor_name').notNull(), detail: text('detail'), createdAt: createdAt(),
}, (table) => [index('company_events_tenant_created').on(table.tenantId, table.createdAt)]);

/** Archivo de los datos anteriores a la Beta (un JSON por empresa). Ya no se lee ni se escribe. */
export const tenantAppData = sqliteTable('tenant_app_data', {
  tenantId: text('tenant_id').primaryKey().references(() => tenants.id, { onDelete: 'cascade' }),
  payload: text('payload').notNull(), updatedAt: integer('updated_at').notNull(),
  /** Aumenta con cada guardado: detecta cambios hechos a la vez por otro usuario. */
  version: integer('version').notNull().default(0),
});

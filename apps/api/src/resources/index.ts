import { Hono } from 'hono';
import type { CompanyInfo, Dashboard } from '@isp-cloud/shared-types';
import { dollars, fieldError, Input, jsonError, mapRole, readBody, sameOrigin, today, type AppContext, type AppEnv, type Row } from '../http';
import { invoices, payments } from './billing';
import { CUSTOMER_SELECT, customers, toCustomer } from './customers';
import { plans } from './plans';
import { TASK_SELECT, tasks, toTask } from './tasks';

/**
 * Negocio del ISP. Se monta después de la sesión: cada consulta filtra por `identity.tenantId`,
 * que sale de la sesión y nunca de la petición.
 */
export const resources = new Hono<AppEnv>();

resources.use('*', async (context, next) => {
  if (context.req.method === 'GET') return next();
  if (!sameOrigin(context)) return jsonError(context, 403, 'Origen no permitido.');
  // Obligatorio al guardar: el navegador declara de qué empresa son los datos (la sesión ya lo comparó).
  if (!context.req.header('X-Tenant-Id')) return jsonError(context, 400, 'Recarga la página para usar la versión actual del panel.');
  if (mapRole(context.get('identity').role) === 'lectura') return jsonError(context, 403, 'Tu rol no permite guardar cambios.');
  return next();
});

resources.route('/plans', plans);
resources.route('/customers', customers);
resources.route('/invoices', invoices);
resources.route('/payments', payments);
resources.route('/tasks', tasks);

resources.get('/dashboard', async (context) => {
  const { tenantId } = context.get('identity');
  const { DB } = context.env;
  const day = today();
  const [totals, debtors, next] = await DB.batch<Row>([
    DB.prepare(`SELECT
        (SELECT COUNT(*) FROM customers WHERE tenant_id = ?1 AND status = 'activo') AS active,
        (SELECT COUNT(*) FROM customers WHERE tenant_id = ?1 AND status = 'cortado') AS cut,
        (SELECT SUM(amount_cents) FROM payments WHERE tenant_id = ?1 AND date = ?2) AS collected_today,
        (SELECT SUM(amount_cents) FROM payments WHERE tenant_id = ?1 AND date BETWEEN substr(?2, 1, 7) || '-01' AND ?2) AS collected_month,
        (SELECT COUNT(*) FROM invoices WHERE tenant_id = ?1 AND paid_cents < amount_cents AND due_date < ?2) AS overdue_count,
        (SELECT SUM(amount_cents - paid_cents) FROM invoices WHERE tenant_id = ?1 AND paid_cents < amount_cents AND due_date < ?2) AS overdue_total,
        (SELECT COUNT(*) FROM tasks WHERE tenant_id = ?1 AND status IN ('pendiente', 'en_proceso')) AS open_tasks,
        EXISTS (SELECT 1 FROM plans WHERE tenant_id = ?1) AS has_plans, EXISTS (SELECT 1 FROM invoices WHERE tenant_id = ?1) AS has_invoices`).bind(tenantId, day),
    DB.prepare(`${CUSTOMER_SELECT} AND d.overdue_cents > 0 ORDER BY d.overdue_since, d.overdue_cents DESC LIMIT 5`).bind(tenantId, day),
    DB.prepare(`${TASK_SELECT} AND t.status IN ('pendiente', 'en_proceso') ORDER BY t.due_date, t.created_at LIMIT 5`).bind(tenantId),
  ]);
  const row = totals.results[0];
  const dashboard: Dashboard = {
    activeCustomers: Number(row.active), cutCustomers: Number(row.cut), collectedToday: dollars(row.collected_today), collectedMonth: dollars(row.collected_month),
    overdueInvoices: Number(row.overdue_count), overdueTotal: dollars(row.overdue_total), openTasks: Number(row.open_tasks),
    debtors: debtors.results.map(toCustomer), nextTasks: next.results.map(toTask), hasPlans: Boolean(row.has_plans), hasInvoices: Boolean(row.has_invoices),
  };
  return context.json(dashboard);
});

/* ---------- Datos básicos de la empresa ---------- */

async function readCompany(context: AppContext): Promise<CompanyInfo> {
  const row = (await context.env.DB.prepare('SELECT name, phone, address, tax_id FROM tenants WHERE id = ?1').bind(context.get('identity').tenantId).first<Row>())!;
  const text = (value: unknown) => value ? String(value) : null;
  return { name: String(row.name), phone: text(row.phone), address: text(row.address), taxId: text(row.tax_id) };
}

resources.get('/company', async (context) => context.json(await readCompany(context)));

resources.put('/company', async (context) => {
  const { role, tenantId } = context.get('identity');
  if (mapRole(role) !== 'admin') return jsonError(context, 403, 'Solo un administrador puede cambiar los datos de la empresa.');
  const input = new Input(await readBody(context));
  const values = [input.required('name', 120, 'Escribe el nombre de la empresa.'), input.optional('phone', 30), input.optional('address', 200), input.optional('taxId', 20)];
  if (input.invalid) return fieldError(context, 400, 'Revisa los datos de la empresa.', input.errors);
  await context.env.DB.prepare('UPDATE tenants SET name = ?2, phone = ?3, address = ?4, tax_id = ?5 WHERE id = ?1').bind(tenantId, ...values).run();
  return context.json(await readCompany(context));
});

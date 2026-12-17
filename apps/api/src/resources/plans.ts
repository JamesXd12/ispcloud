import { Hono } from 'hono';
import type { Plan } from '@isp-cloud/shared-types';
import { cents, dollars, fieldError, Input, isForeignKeyError, jsonError, mapRole, nowSeconds, readBody, type AppEnv, type Row } from '../http';

export const plans = new Hono<AppEnv>();

const SELECT = `SELECT p.*, (SELECT COUNT(*) FROM customers c WHERE c.tenant_id = p.tenant_id AND c.plan_id = p.id) AS customers FROM plans p WHERE p.tenant_id = ?1`;
const toPlan = (row: Row): Plan => ({
  id: String(row.id), name: String(row.name), downMbps: Number(row.down_mbps), upMbps: Number(row.up_mbps), price: dollars(row.price_cents), customers: Number(row.customers),
});

plans.use('*', async (context, next) => {
  if (context.req.method !== 'GET' && mapRole(context.get('identity').role) !== 'admin') return jsonError(context, 403, 'Solo un administrador puede cambiar los planes.');
  return next();
});

function readPlan(body: Row) {
  const input = new Input(body);
  return {
    input, name: input.required('name', 60, 'Escribe el nombre del plan.'),
    down: input.number('downMbps', 0.1, 100_000, 'Escribe la velocidad de bajada.'), up: input.number('upMbps', 0.1, 100_000, 'Escribe la velocidad de subida.'),
    price: cents(input.number('price', 0, 100_000, 'Escribe el precio mensual.')),
  };
}

plans.get('/', async (context) => {
  const { results } = await context.env.DB.prepare(`${SELECT} ORDER BY p.price_cents, p.name`).bind(context.get('identity').tenantId).all<Row>();
  return context.json(results.map(toPlan));
});

plans.post('/', async (context) => {
  const { input, name, down, up, price } = readPlan(await readBody(context));
  if (input.invalid) return fieldError(context, 400, 'Revisa los datos del plan.', input.errors);
  const { tenantId } = context.get('identity');
  const id = crypto.randomUUID();
  await context.env.DB.prepare('INSERT INTO plans (tenant_id, id, name, down_mbps, up_mbps, price_cents, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)')
    .bind(tenantId, id, name, down, up, price, nowSeconds()).run();
  return context.json(toPlan((await context.env.DB.prepare(`${SELECT} AND p.id = ?2`).bind(tenantId, id).first<Row>())!), 201);
});

/** Cambiar el precio no altera las facturas ya generadas. */
plans.put('/:id', async (context) => {
  const { input, name, down, up, price } = readPlan(await readBody(context));
  if (input.invalid) return fieldError(context, 400, 'Revisa los datos del plan.', input.errors);
  const { tenantId } = context.get('identity');
  const id = context.req.param('id');
  await context.env.DB.prepare('UPDATE plans SET name = ?3, down_mbps = ?4, up_mbps = ?5, price_cents = ?6 WHERE tenant_id = ?1 AND id = ?2').bind(tenantId, id, name, down, up, price).run();
  const row = await context.env.DB.prepare(`${SELECT} AND p.id = ?2`).bind(tenantId, id).first<Row>();
  return row ? context.json(toPlan(row)) : jsonError(context, 404, 'Plan no encontrado.');
});

plans.delete('/:id', async (context) => {
  try {
    const result = await context.env.DB.prepare('DELETE FROM plans WHERE tenant_id = ?1 AND id = ?2').bind(context.get('identity').tenantId, context.req.param('id')).run();
    return Number(result.meta.changes) ? context.body(null, 204) : jsonError(context, 404, 'Plan no encontrado.');
  } catch (error) {
    if (isForeignKeyError(error)) return jsonError(context, 409, 'Hay clientes con este plan. Cámbialos de plan antes de eliminarlo.');
    throw error;
  }
});

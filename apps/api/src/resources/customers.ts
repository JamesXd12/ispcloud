import { Hono } from 'hono';
import type { Customer, CustomerDetail, CustomerStatus } from '@isp-cloud/shared-types';
import { assignments, dollars, fieldError, Input, isForeignKeyError, jsonError, nowSeconds, readBody, today, type AppContext, type AppEnv, type Row } from '../http';
import { INVOICE_SELECT, PAYMENT_SELECT, toInvoice, toPayment } from './billing';
import { TASK_SELECT, toTask } from './tasks';

export const customers = new Hono<AppEnv>();

const MAX_IMPORT = 1000;
const STATUSES = ['activo', 'cortado'] as const;

/** Cliente con su plan y lo que debe. Parámetros: ?1 empresa, ?2 hoy. Solo lee facturas con saldo (índice `invoices_open`). */
export const CUSTOMER_SELECT = `SELECT c.*, p.name AS plan_name, p.price_cents, d.balance_cents, d.overdue_cents, d.overdue_since
  FROM customers c
  LEFT JOIN plans p ON p.tenant_id = c.tenant_id AND p.id = c.plan_id
  LEFT JOIN (
    SELECT customer_id, SUM(amount_cents - paid_cents) AS balance_cents,
      SUM(CASE WHEN due_date < ?2 THEN amount_cents - paid_cents ELSE 0 END) AS overdue_cents,
      MIN(CASE WHEN due_date < ?2 THEN due_date END) AS overdue_since
    FROM invoices WHERE tenant_id = ?1 AND paid_cents < amount_cents GROUP BY customer_id
  ) d ON d.customer_id = c.id
  WHERE c.tenant_id = ?1`;

const text = (value: unknown) => value === null || value === undefined ? null : String(value);
const numeric = (value: unknown) => value === null || value === undefined ? null : Number(value);
export const toCustomer = (row: Row): Customer => ({
  id: String(row.id), code: String(row.code), name: String(row.name), phone: String(row.phone), address: text(row.address), reference: text(row.reference),
  lat: numeric(row.lat), lng: numeric(row.lng), planId: text(row.plan_id), planName: text(row.plan_name), price: row.plan_id ? dollars(row.price_cents) : null,
  cutDay: Number(row.cut_day), status: row.status as CustomerStatus, cutAt: text(row.cut_at), notes: text(row.notes),
  balance: dollars(row.balance_cents), overdue: dollars(row.overdue_cents), overdueSince: text(row.overdue_since),
});

const findCustomer = (context: AppContext, id: string) =>
  context.env.DB.prepare(`${CUSTOMER_SELECT} AND c.id = ?3`).bind(context.get('identity').tenantId, today(), id).first<Row>();

/** Columnas presentes en la petición. Al crear se exigen todas las obligatorias; al editar, solo las enviadas. */
function readCustomer(body: Row, creating: boolean) {
  const input = new Input(body);
  const values: Row = {};
  const sent = (key: string) => creating || input.has(key);
  if (sent('name')) values.name = input.required('name', 120, 'Escribe el nombre.');
  if (sent('phone')) {
    const phone = input.required('phone', 30, 'Escribe el teléfono.');
    const digits = phone.replace(/\D/g, '').length;
    if (!input.errors.phone && (digits < 7 || digits > 15 || !/^[\d\s()+.-]+$/.test(phone))) input.errors.phone = 'Escribe un teléfono válido, por ejemplo 0991234567.';
    values.phone = phone;
  }
  if (sent('address')) values.address = input.optional('address', 200);
  if (sent('reference')) values.reference = input.optional('reference', 200);
  if (sent('notes')) values.notes = input.optional('notes', 4000);
  if (sent('planId')) values.plan_id = input.optional('planId', 100);
  if (input.has('cutDay')) {
    values.cut_day = input.number('cutDay', 1, 31, 'Escribe un día entre 1 y 31.');
    if (!Number.isInteger(values.cut_day)) input.errors.cutDay = 'Escribe un día entre 1 y 31.';
  }
  if (input.has('lat') || input.has('lng')) {
    const empty = (body.lat ?? null) === null && (body.lng ?? null) === null;
    values.lat = empty ? null : input.number('lat', -90, 90, 'La latitud no es válida.');
    values.lng = empty ? null : input.number('lng', -180, 180, 'La longitud no es válida.');
  }
  if (input.has('status')) values.status = input.oneOf('status', STATUSES, 'El estado debe ser activo o cortado.');
  return { values, errors: input.errors, invalid: input.invalid };
}

customers.get('/', async (context) => {
  const { results } = await context.env.DB.prepare(`${CUSTOMER_SELECT} ORDER BY c.name COLLATE NOCASE`).bind(context.get('identity').tenantId, today()).all<Row>();
  return context.json(results.map(toCustomer));
});

customers.get('/:id', async (context) => {
  const { tenantId } = context.get('identity');
  const id = context.req.param('id');
  const { DB } = context.env;
  const [customer, invoices, payments, tasks] = await DB.batch<Row>([
    DB.prepare(`${CUSTOMER_SELECT} AND c.id = ?3`).bind(tenantId, today(), id),
    DB.prepare(`${INVOICE_SELECT} AND i.customer_id = ?2 ORDER BY i.due_date DESC LIMIT 60`).bind(tenantId, id),
    DB.prepare(`${PAYMENT_SELECT} AND p.customer_id = ?2 ORDER BY p.date DESC, p.created_at DESC LIMIT 60`).bind(tenantId, id),
    DB.prepare(`${TASK_SELECT} AND t.customer_id = ?2 ORDER BY t.due_date DESC LIMIT 30`).bind(tenantId, id),
  ]);
  if (!customer.results[0]) return jsonError(context, 404, 'Cliente no encontrado.');
  const detail: CustomerDetail = {
    customer: toCustomer(customer.results[0]), invoices: invoices.results.map(toInvoice), payments: payments.results.map(toPayment), tasks: tasks.results.map(toTask),
  };
  return context.json(detail);
});

/** Último número usado (CL-0001…). Va dentro del INSERT: dos altas a la vez no obtienen el mismo código. */
const LAST_CODE = `COALESCE((SELECT MAX(CAST(substr(code, 4) AS INTEGER)) FROM customers WHERE tenant_id = ?1), 0)`;

customers.post('/', async (context) => {
  const { values, errors, invalid } = readCustomer(await readBody(context), true);
  if (invalid) return fieldError(context, 400, 'Revisa los datos del cliente.', errors);
  const id = crypto.randomUUID();
  try {
    await context.env.DB.prepare(`INSERT INTO customers (tenant_id, id, code, name, phone, address, reference, lat, lng, plan_id, cut_day, status, cut_at, notes, created_at)
      SELECT ?1, ?2, 'CL-' || printf('%04d', ${LAST_CODE} + 1), ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14`)
      .bind(context.get('identity').tenantId, id, values.name, values.phone, values.address, values.reference, values.lat ?? null, values.lng ?? null, values.plan_id,
        values.cut_day ?? 5, values.status ?? 'activo', values.status === 'cortado' ? today() : null, values.notes, nowSeconds()).run();
  } catch (error) {
    if (isForeignKeyError(error)) return fieldError(context, 400, 'El plan ya no existe.', { planId: 'Elige otro plan.' });
    throw error;
  }
  return context.json(toCustomer((await findCustomer(context, id))!), 201);
});

/** Alta desde CSV: todo o nada, en una sola sentencia. */
customers.post('/import', async (context) => {
  const { customers: rows } = await readBody(context);
  if (!Array.isArray(rows) || !rows.length || rows.length > MAX_IMPORT) return jsonError(context, 400, `Envía entre 1 y ${MAX_IMPORT} clientes por archivo.`);
  const clean: Row[] = [];
  for (const [index, row] of rows.entries()) {
    const { values, errors, invalid } = readCustomer(row && typeof row === 'object' ? row as Row : {}, true);
    if (invalid) return jsonError(context, 400, `Cliente ${index + 1}: ${Object.values(errors)[0]}`);
    clean.push({ ...values, id: crypto.randomUUID(), cut_day: values.cut_day ?? 5, status: values.status ?? 'activo' });
  }
  try {
    await context.env.DB.prepare(`INSERT INTO customers (tenant_id, id, code, name, phone, address, reference, lat, lng, plan_id, cut_day, status, cut_at, notes, created_at)
      SELECT ?1, value ->> '$.id', 'CL-' || printf('%04d', ${LAST_CODE} + key + 1), value ->> '$.name', value ->> '$.phone', value ->> '$.address', value ->> '$.reference',
        value ->> '$.lat', value ->> '$.lng', value ->> '$.plan_id', value ->> '$.cut_day', value ->> '$.status', CASE WHEN value ->> '$.status' = 'cortado' THEN ?3 END, value ->> '$.notes', ?4
      FROM json_each(?2)`).bind(context.get('identity').tenantId, JSON.stringify(clean), today(), nowSeconds()).run();
  } catch (error) {
    if (isForeignKeyError(error)) return jsonError(context, 400, 'Uno de los planes ya no existe. Vuelve a leer el archivo.');
    throw error;
  }
  return context.json({ created: clean.length }, 201);
});

/** Edición parcial: datos, notas o corte/reactivación. Solo registra el corte; el equipo de red se cambia aparte. */
customers.patch('/:id', async (context) => {
  const { values, errors, invalid } = readCustomer(await readBody(context), false);
  if (invalid) return fieldError(context, 400, 'Revisa los datos del cliente.', errors);
  if (!Object.keys(values).length) return jsonError(context, 400, 'No hay cambios que guardar.');
  const id = context.req.param('id');
  const set = assignments(values, 4);
  // Conserva la fecha original si ya estaba cortado.
  const cutAt = values.status === 'cortado' ? ", cut_at = CASE WHEN status = 'cortado' THEN cut_at ELSE ?3 END" : values.status === 'activo' ? ', cut_at = NULL' : '';
  try {
    // `?3 IS NOT NULL` solo mantiene usado el parámetro cuando no cambia el estado.
    await context.env.DB.prepare(`UPDATE customers SET ${set.sql}${cutAt} WHERE tenant_id = ?1 AND id = ?2 AND ?3 IS NOT NULL`)
      .bind(context.get('identity').tenantId, id, today(), ...set.values).run();
  } catch (error) {
    if (isForeignKeyError(error)) return fieldError(context, 400, 'El plan ya no existe.', { planId: 'Elige otro plan.' });
    throw error;
  }
  const row = await findCustomer(context, id);
  return row ? context.json(toCustomer(row)) : jsonError(context, 404, 'Cliente no encontrado.');
});

/** Solo para altas equivocadas: con facturas no se elimina, para no perder el historial de cobros. */
customers.delete('/:id', async (context) => {
  const { tenantId } = context.get('identity');
  const id = context.req.param('id');
  const { DB } = context.env;
  const free = 'NOT EXISTS (SELECT 1 FROM invoices WHERE tenant_id = ?1 AND customer_id = ?2)';
  const [, removed] = await DB.batch([
    DB.prepare(`UPDATE tasks SET customer_id = NULL WHERE tenant_id = ?1 AND customer_id = ?2 AND ${free}`).bind(tenantId, id),
    DB.prepare(`DELETE FROM customers WHERE tenant_id = ?1 AND id = ?2 AND ${free}`).bind(tenantId, id),
  ]);
  if (Number(removed.meta.changes)) return context.body(null, 204);
  return await findCustomer(context, id) ? jsonError(context, 409, 'Tiene facturas registradas. Márcalo como cortado en vez de eliminarlo.') : jsonError(context, 404, 'Cliente no encontrado.');
});

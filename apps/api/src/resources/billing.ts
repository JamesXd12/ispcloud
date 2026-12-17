import { Hono } from 'hono';
import type { Invoice, MonthlyPreview, Payment, PaymentMethod, PaymentResult } from '@isp-cloud/shared-types';
import { cents, dollars, fieldError, Input, isForeignKeyError, isPeriod, jsonError, mapRole, nowSeconds, readBody, today, type AppContext, type AppEnv, type Row } from '../http';

export const invoices = new Hono<AppEnv>();
export const payments = new Hono<AppEnv>();

export const INVOICE_SELECT = `SELECT i.*, c.name AS customer_name FROM invoices i JOIN customers c ON c.tenant_id = i.tenant_id AND c.id = i.customer_id WHERE i.tenant_id = ?1`;
export const PAYMENT_SELECT = `SELECT p.*, c.name AS customer_name, i.period, i.concept FROM payments p
  JOIN customers c ON c.tenant_id = p.tenant_id AND c.id = p.customer_id JOIN invoices i ON i.tenant_id = p.tenant_id AND i.id = p.invoice_id WHERE p.tenant_id = ?1`;

/** El estado no se guarda: sale de lo pagado y de la fecha, así nunca queda desactualizado. */
export const toInvoice = (row: Row): Invoice => {
  const balance = Number(row.amount_cents) - Number(row.paid_cents);
  return {
    id: String(row.id), customerId: String(row.customer_id), customerName: String(row.customer_name), period: String(row.period), concept: row.concept ? String(row.concept) : null,
    amount: dollars(row.amount_cents), balance: dollars(balance), dueDate: String(row.due_date), status: balance <= 0 ? 'pagada' : String(row.due_date) < today() ? 'vencida' : 'pendiente',
  };
};
export const toPayment = (row: Row): Payment => ({
  id: String(row.id), customerId: String(row.customer_id), customerName: String(row.customer_name), invoiceId: String(row.invoice_id), period: String(row.period),
  concept: row.concept ? String(row.concept) : null, amount: dollars(row.amount_cents), method: row.method as PaymentMethod, date: String(row.date), user: row.user_name ? String(row.user_name) : null,
});

/* ---------- Facturas ---------- */

invoices.get('/', async (context) => {
  const period = context.req.query('period');
  if (!isPeriod(period)) return jsonError(context, 400, 'Elige un mes válido.');
  const { results } = await context.env.DB.prepare(`${INVOICE_SELECT} AND i.period = ?2 ORDER BY c.name COLLATE NOCASE, i.due_date`).bind(context.get('identity').tenantId, period).all<Row>();
  return context.json(results.map(toInvoice));
});

/** Clientes activos con plan de precio mayor a cero que aún no tienen la mensualidad de ?2. */
const BILLABLE = `FROM customers c JOIN plans p ON p.tenant_id = c.tenant_id AND p.id = c.plan_id AND p.price_cents > 0
  WHERE c.tenant_id = ?1 AND c.status = 'activo' AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.tenant_id = ?1 AND i.customer_id = c.id AND i.period = ?2 AND i.concept IS NULL)`;

const previewStatement = (context: AppContext, period: string) => context.env.DB.prepare(`SELECT COUNT(*) AS count, COALESCE(SUM(p.price_cents), 0) AS total,
    (SELECT COUNT(*) FROM invoices WHERE tenant_id = ?1 AND period = ?2 AND concept IS NULL) AS billed,
    (SELECT COUNT(*) FROM customers x LEFT JOIN plans y ON y.tenant_id = x.tenant_id AND y.id = x.plan_id WHERE x.tenant_id = ?1 AND x.status = 'activo' AND COALESCE(y.price_cents, 0) = 0) AS unplanned
  ${BILLABLE}`).bind(context.get('identity').tenantId, period);
const toPreview = (period: string, row: Row): MonthlyPreview => ({
  period, count: Number(row.count), total: dollars(row.total), alreadyBilled: Number(row.billed), withoutPlan: Number(row.unplanned),
});

/** Se factura hasta el mes siguiente: más allá suele ser un error al elegir el mes. */
function billingPeriod(value: unknown) {
  if (!isPeriod(value)) return null;
  const [year, month] = today().split('-').map(Number);
  const next = month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, '0')}`;
  return value <= next ? value : null;
}
const PERIOD_ERROR = 'Elige un mes que no pase del siguiente.';

invoices.get('/monthly', async (context) => {
  const period = billingPeriod(context.req.query('period'));
  if (!period) return jsonError(context, 400, PERIOD_ERROR);
  return context.json(toPreview(period, (await previewStatement(context, period).first<Row>())!));
});

/**
 * Genera las mensualidades que faltan. Repetirla, o que dos personas la ejecuten a la vez, no
 * duplica: lo impide el índice `invoices_monthly_unique`. Vence el día de corte de cada cliente
 * (o el último del mes) y, si en el mes actual ese día ya pasó, hoy.
 */
invoices.post('/monthly', async (context) => {
  const period = billingPeriod((await readBody(context)).period);
  if (!period) return fieldError(context, 400, PERIOD_ERROR, { period: PERIOD_ERROR });
  const [preview] = await context.env.DB.batch<Row>([
    previewStatement(context, period),
    context.env.DB.prepare(`INSERT INTO invoices (tenant_id, id, customer_id, period, amount_cents, due_date, created_at)
      SELECT c.tenant_id, lower(hex(randomblob(16))), c.id, ?2, p.price_cents,
        MAX(MIN(date(?2 || '-01', '+' || (c.cut_day - 1) || ' days'), date(?2 || '-01', '+1 month', '-1 day')), CASE WHEN ?2 = substr(?3, 1, 7) THEN ?3 ELSE '' END), ?4
      ${BILLABLE} ON CONFLICT (tenant_id, customer_id, period) WHERE concept IS NULL DO NOTHING`).bind(context.get('identity').tenantId, period, today(), nowSeconds()),
  ]);
  return context.json(toPreview(period, preview.results[0]), 201);
});

/** Cobro aparte de la mensualidad: instalación, equipo… */
invoices.post('/', async (context) => {
  const input = new Input(await readBody(context));
  const customerId = input.required('customerId', 100, 'Elige un cliente.');
  const concept = input.required('concept', 80, 'Escribe el motivo.');
  const amount = cents(input.number('amount', 0.01, 100_000, 'Escribe un monto mayor a cero.'));
  const dueDate = input.date('dueDate');
  if (input.invalid) return fieldError(context, 400, 'Revisa los datos del cobro.', input.errors);
  const { tenantId } = context.get('identity');
  const id = crypto.randomUUID();
  try {
    await context.env.DB.prepare('INSERT INTO invoices (tenant_id, id, customer_id, period, concept, amount_cents, due_date, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)')
      .bind(tenantId, id, customerId, today().slice(0, 7), concept, amount, dueDate, nowSeconds()).run();
  } catch (error) {
    if (isForeignKeyError(error)) return jsonError(context, 404, 'Cliente no encontrado.');
    throw error;
  }
  return context.json(toInvoice((await context.env.DB.prepare(`${INVOICE_SELECT} AND i.id = ?2`).bind(tenantId, id).first<Row>())!), 201);
});

/** Anular: solo si no tiene pagos, para no perder dinero registrado. */
invoices.delete('/:id', async (context) => {
  const { tenantId } = context.get('identity');
  const id = context.req.param('id');
  const result = await context.env.DB.prepare(`DELETE FROM invoices WHERE tenant_id = ?1 AND id = ?2 AND paid_cents = 0
    AND NOT EXISTS (SELECT 1 FROM payments WHERE tenant_id = ?1 AND invoice_id = ?2)`).bind(tenantId, id).run();
  if (Number(result.meta.changes)) return context.body(null, 204);
  const exists = await context.env.DB.prepare('SELECT 1 FROM invoices WHERE tenant_id = ?1 AND id = ?2').bind(tenantId, id).first();
  return exists ? jsonError(context, 409, 'La factura ya tiene pagos y no se puede anular.') : jsonError(context, 404, 'Factura no encontrada.');
});

/* ---------- Pagos ---------- */

payments.get('/', async (context) => {
  const period = context.req.query('month');
  if (!isPeriod(period)) return jsonError(context, 400, 'Elige un mes válido.');
  const { results } = await context.env.DB.prepare(`${PAYMENT_SELECT} AND p.date BETWEEN ?2 || '-01' AND ?2 || '-31' ORDER BY p.date DESC, p.created_at DESC`)
    .bind(context.get('identity').tenantId, period).all<Row>();
  return context.json(results.map(toPayment));
});

/** Lo pagado de las facturas tocadas, recalculado desde los pagos en la misma operación que los cambia. */
const PAID = 'MIN(amount_cents, COALESCE((SELECT SUM(p.amount_cents) FROM payments p WHERE p.tenant_id = ?1 AND p.invoice_id = invoices.id), 0))';

/** Abono total o parcial: se reparte entre las facturas con saldo, de la más antigua a la más nueva. */
payments.post('/', async (context) => {
  const input = new Input(await readBody(context));
  const receiptId = input.required('id', 60, 'Falta el identificador del pago.');
  const customerId = input.required('customerId', 100, 'Elige un cliente.');
  const amount = cents(input.number('amount', 0.01, 100_000, 'Escribe un monto mayor a cero.'));
  const method = input.oneOf('method', ['efectivo', 'transferencia'] as const, 'Elige la forma de pago.');
  const date = input.date('date');
  if (date > today()) input.errors.date = 'La fecha no puede ser futura.';
  if (input.invalid) return fieldError(context, 400, 'Revisa los datos del pago.', input.errors);
  const { tenantId, user } = context.get('identity');
  const { DB } = context.env;
  await DB.batch([
    DB.prepare(`INSERT INTO payments (tenant_id, id, receipt_id, customer_id, invoice_id, amount_cents, method, date, user_name, created_at)
      SELECT ?1, lower(hex(randomblob(16))), ?3, ?2, id, MIN(balance, ?4 - previous), ?5, ?6, ?7, ?8 FROM (
        SELECT id, amount_cents - paid_cents AS balance, SUM(amount_cents - paid_cents) OVER () AS debt,
          COALESCE(SUM(amount_cents - paid_cents) OVER (ORDER BY due_date, id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0) AS previous
        FROM invoices WHERE tenant_id = ?1 AND customer_id = ?2 AND paid_cents < amount_cents
      ) WHERE previous < ?4 AND debt >= ?4 AND NOT EXISTS (SELECT 1 FROM payments WHERE tenant_id = ?1 AND receipt_id = ?3)`)
      .bind(tenantId, customerId, receiptId, amount, method, date, user.name, nowSeconds()),
    DB.prepare(`UPDATE invoices SET paid_cents = ${PAID} WHERE tenant_id = ?1 AND id IN (SELECT invoice_id FROM payments WHERE tenant_id = ?1 AND receipt_id = ?2)`).bind(tenantId, receiptId),
  ]);
  const state = await DB.prepare(`SELECT status, (SELECT COALESCE(SUM(amount_cents - paid_cents), 0) FROM invoices WHERE tenant_id = ?1 AND customer_id = ?2 AND paid_cents < amount_cents) AS balance,
      (SELECT SUM(amount_cents) FROM payments WHERE tenant_id = ?1 AND receipt_id = ?3 AND customer_id = ?2) AS saved
    FROM customers WHERE tenant_id = ?1 AND id = ?2`).bind(tenantId, customerId, receiptId).first<Row>();
  if (!state) return jsonError(context, 404, 'Cliente no encontrado.');
  if (!state.saved) {
    const debt = `$${dollars(state.balance).toFixed(2)}`;
    return fieldError(context, 409, Number(state.balance) ? `El saldo es ${debt}. Registra como máximo ese monto.` : 'Este cliente no tiene saldo pendiente.', { amount: `Saldo: ${debt}.` });
  }
  const result: PaymentResult = { amount: dollars(state.saved), balance: dollars(state.balance), customerStatus: state.status as PaymentResult['customerStatus'] };
  return context.json(result, 201);
});

/** Corrige un pago mal registrado: la factura recupera su saldo. */
payments.delete('/:id', async (context) => {
  const { tenantId, role } = context.get('identity');
  if (mapRole(role) !== 'admin') return jsonError(context, 403, 'Solo un administrador puede anular pagos.');
  const { DB } = context.env;
  const id = context.req.param('id');
  const payment = await DB.prepare('SELECT invoice_id FROM payments WHERE tenant_id = ?1 AND id = ?2').bind(tenantId, id).first<Row>();
  if (!payment) return jsonError(context, 404, 'Pago no encontrado.');
  await DB.batch([
    DB.prepare('DELETE FROM payments WHERE tenant_id = ?1 AND id = ?2').bind(tenantId, id),
    DB.prepare(`UPDATE invoices SET paid_cents = ${PAID} WHERE tenant_id = ?1 AND id = ?2`).bind(tenantId, payment.invoice_id),
  ]);
  return context.body(null, 204);
});

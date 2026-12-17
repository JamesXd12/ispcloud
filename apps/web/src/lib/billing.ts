/** Reglas de facturación: estado y saldo de facturas y generación de las mensualidades. */
import { localDateInput } from '@/lib/format';
import type { Customer, Invoice, InvoiceStatus, Payment, Plan } from '@/types';

/** Redondea a centavos para que las sumas de decimales no dejen saldos como 0.0000001. */
const cents = (value: number) => Math.round(value * 100) / 100;

/** Total pagado por factura. */
export function paidByInvoice(payments: Payment[]) {
  const paid = new Map<string, number>();
  payments.forEach(payment => paid.set(payment.invoiceId, cents((paid.get(payment.invoiceId) ?? 0) + payment.amount)));
  return paid;
}

export const invoiceBalance = (invoice: Invoice, paid: Map<string, number>) =>
  invoice.status === 'pagada' ? 0 : Math.max(0, cents(invoice.amount - (paid.get(invoice.id) ?? 0)));

/**
 * Pone al día el estado de las facturas: pagada si los pagos la cubren, vencida si pasó su
 * fecha. Devuelve la misma lista si nada cambia, para no provocar guardados innecesarios.
 */
export function settleInvoices(invoices: Invoice[], payments: Payment[], today = localDateInput()): Invoice[] {
  const paid = paidByInvoice(payments);
  let changed = false;
  const next = invoices.map(invoice => {
    if (invoice.status === 'pagada') return invoice;
    const status: InvoiceStatus = (paid.get(invoice.id) ?? 0) >= invoice.amount ? 'pagada'
      : invoice.status === 'pendiente' && invoice.dueDate && invoice.dueDate < today ? 'vencida' : invoice.status;
    if (status === invoice.status) return invoice;
    changed = true;
    return { ...invoice, status };
  });
  return changed ? next : invoices;
}

export interface MonthlyBilling {
  /** Facturas nuevas, aún sin guardar. */
  invoices: Invoice[];
  /** Clientes activos que ya tenían la mensualidad de ese periodo. */
  alreadyBilled: number;
  /** Clientes activos sin plan o con un plan sin precio: no se les puede facturar. */
  withoutPlan: Customer[];
}

/**
 * Mensualidades que faltan en un periodo, para clientes activos con plan. Se puede repetir
 * sin duplicar: el número sale del periodo y el código del cliente, así que si dos personas
 * las generan a la vez resultan las mismas facturas.
 */
export function monthlyInvoices(data: { customers: Customer[]; plans: Plan[]; invoices: Invoice[] }, period: string, dueDate: string): MonthlyBilling {
  const prices = new Map(data.plans.map(plan => [plan.id, plan.price]));
  // Las facturas sueltas llevan concepto; la mensualidad no.
  const billed = new Set(data.invoices.filter(invoice => invoice.period === period && !invoice.concept).map(invoice => invoice.customerId));
  const ids = new Set(data.invoices.map(invoice => invoice.id));
  const result: MonthlyBilling = { invoices: [], alreadyBilled: 0, withoutPlan: [] };
  data.customers.filter(customer => customer.status === 'activo').forEach(customer => {
    if (billed.has(customer.id)) { result.alreadyBilled += 1; return; }
    const price = prices.get(customer.planId) ?? 0;
    if (price <= 0) { result.withoutPlan.push(customer); return; }
    const base = `F-${period}-${customer.code.replace(/[^A-Za-z0-9]/g, '')}`;
    const id = ids.has(base) ? `${base}-${customer.id}` : base;
    ids.add(id);
    result.invoices.push({ id, customerId: customer.id, period, amount: price, status: 'pendiente', dueDate });
  });
  return result;
}

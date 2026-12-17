import { describe, expect, it } from 'vitest';
import { invoiceBalance, monthlyInvoices, paidByInvoice, settleInvoices } from '@/lib/billing';
import type { Customer, Invoice, Payment } from '@/types';

const customer = (id: string, extra: Partial<Customer> = {}): Customer => ({ id, code: `CL-000${id}`, name: `Cliente ${id}`, phone: '0991234567', city: 'Quito', planId: 'p1', status: 'activo', ...extra });
const invoice = (id: string, extra: Partial<Invoice> = {}): Invoice => ({ id, customerId: '1', period: '2026-12', amount: 25, status: 'pendiente', dueDate: '2026-12-10', ...extra });
const payment = (id: string, invoiceId: string, amount: number): Payment => ({ id, invoiceId, customerId: '1', method: 'Efectivo', amount, date: '2026-12-05' });
const plans = [{ id: 'p1', name: 'Hogar', downMbps: 100, upMbps: 50, price: 25 }, { id: 'gratis', name: 'Cortesía', downMbps: 10, upMbps: 10, price: 0 }];

describe('mensualidades', () => {
  it('factura solo a activos con plan y avisa de los que no tienen precio', () => {
    const customers = [customer('1'), customer('2', { status: 'suspendido' }), customer('3', { status: 'pendiente' }), customer('4', { planId: '' }), customer('5', { planId: 'gratis' })];
    const result = monthlyInvoices({ customers, plans, invoices: [] }, '2026-12', '2026-12-10');
    expect(result.invoices).toEqual([{ id: 'F-2026-12-CL0001', customerId: '1', period: '2026-12', amount: 25, status: 'pendiente', dueDate: '2026-12-10' }]);
    expect(result.withoutPlan.map(item => item.id)).toEqual(['4', '5']);
  });

  it('repetirla no duplica, y una factura suelta del mismo mes no cuenta como mensualidad', () => {
    const customers = [customer('1'), customer('2')];
    const first = monthlyInvoices({ customers: [customers[0]], plans, invoices: [] }, '2026-12', '2026-12-10').invoices;
    const again = monthlyInvoices({ customers, plans, invoices: [...first, invoice('F-x', { customerId: '2', concept: 'Instalación' })] }, '2026-12', '2026-12-10');
    expect(again.alreadyBilled).toBe(1);
    expect(again.invoices.map(item => item.customerId)).toEqual(['2']);
  });

  it('dos clientes con el mismo código reciben números distintos', () => {
    const { invoices } = monthlyInvoices({ customers: [customer('1'), customer('2', { code: 'CL-0001' })], plans, invoices: [] }, '2026-12', '2026-12-10');
    expect(new Set(invoices.map(item => item.id)).size).toBe(2);
  });
});

describe('estado y saldo de facturas', () => {
  it('vence al pasar la fecha, no el mismo día', () => {
    expect(settleInvoices([invoice('a')], [], '2026-12-10')[0].status).toBe('pendiente');
    expect(settleInvoices([invoice('a')], [], '2026-12-11')[0].status).toBe('vencida');
  });

  it('queda pagada cuando los abonos la cubren, sin errores de decimales', () => {
    const payments = [payment('x', 'a', 0.1), payment('y', 'a', 0.2)];
    expect(settleInvoices([invoice('a', { amount: 0.3 })], payments, '2026-12-20')[0].status).toBe('pagada');
    expect(invoiceBalance(invoice('b', { amount: 25 }), paidByInvoice([payment('z', 'b', 10.1)]))).toBe(14.9);
  });

  it('devuelve la misma lista si no hay cambios', () => {
    const invoices = [invoice('a')];
    expect(settleInvoices(invoices, [], '2026-12-01')).toBe(invoices);
  });
});

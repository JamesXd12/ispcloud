import { describe, expect, it } from 'vitest';
import { addDays, localDateInput } from '@/lib/format';
import { accountMatches, buildAccounts } from '@/lib/insights';
import type { AppData } from '@/lib/repository';
import type { Customer, Invoice, Payment } from '@/types';

const day = (offset: number) => localDateInput(addDays(new Date(), offset));

function customer(id: string, extra: Partial<Customer> = {}): Customer {
  return { id, code: `CL-${id}`, name: `Cliente ${id}`, phone: '0991234567', city: 'Quito', planId: 'p1', status: 'activo', ...extra };
}

function data(customers: Customer[], invoices: Invoice[], payments: Payment[] = []): AppData {
  return {
    customers, invoices, payments, plans: [{ id: 'p1', name: 'Hogar 100', downMbps: 100, upMbps: 50, price: 25 }],
    services: [{ id: 's1', customerId: 'a', type: 'Fibra GPON', ip: '10.20.0.5', onu: 'ZTEG1234', installedAt: day(-100), pppoeUser: 'ana.p' }],
    tasks: [], cutEvents: [], networkDevices: [], expenses: [], cashClosures: [], customerNotes: [], attachments: [], customerActivity: [],
  };
}

describe('buildAccounts: saldo y regla "pendiente de corte"', () => {
  it('descuenta abonos y marca para corte a un activo con facturas vencidas', () => {
    const [account] = buildAccounts(data(
      [customer('a')],
      [{ id: 'i1', customerId: 'a', period: '2026-11', amount: 25, status: 'vencida', dueDate: day(-10) },
        { id: 'i2', customerId: 'a', period: '2026-12', amount: 25, status: 'pendiente', dueDate: day(5) }],
      [{ id: 'pay', invoiceId: 'i1', customerId: 'a', method: 'Efectivo', amount: 10, date: day(-2) }],
    ));
    expect(account.debt).toBe(40);
    expect(account.overdueInvoices).toBe(1);
    expect(account.daysOverdue).toBe(10);
    expect(account.pendingCut).toBe(true);
    expect(account.plan?.name).toBe('Hogar 100');
  });

  it('no corta a quien está al día, a un suspendido ni antes de la fecha de corte', () => {
    const accounts = buildAccounts(data(
      [customer('a'), customer('b', { status: 'suspendido' }), customer('c', { nextCutDate: day(3) }), customer('d', { nextCutDate: day(0) })],
      [{ id: 'i1', customerId: 'a', period: '2026-12', amount: 25, status: 'pagada' },
        { id: 'i2', customerId: 'b', period: '2026-11', amount: 25, status: 'vencida', dueDate: day(-30) },
        { id: 'i3', customerId: 'c', period: '2026-12', amount: 25, status: 'pendiente' },
        { id: 'i4', customerId: 'd', period: '2026-12', amount: 25, status: 'pendiente' }],
    ));
    expect(accounts.map(account => [account.customer.id, account.pendingCut])).toEqual([['a', false], ['b', false], ['c', false], ['d', true]]);
    expect(accounts[0].debt).toBe(0);
  });

  it('un pago mayor a la factura no genera saldo negativo', () => {
    const [account] = buildAccounts(data([customer('a')],
      [{ id: 'i1', customerId: 'a', period: '2026-12', amount: 25, status: 'pendiente' }],
      [{ id: 'pay', invoiceId: 'i1', customerId: 'a', method: 'Transferencia', amount: 30, date: day(0) }]));
    expect(account.debt).toBe(0);
    expect(account.hasPendingPayment).toBe(false);
  });
});

describe('accountMatches', () => {
  it('busca por nombre sin tildes y por datos de conexión', () => {
    const [account] = buildAccounts(data([customer('a', { name: 'Ana Pérez', identification: '1700000001' })], []));
    expect(accountMatches(account, 'perez')).toBe(true);
    expect(accountMatches(account, '10.20.0.5')).toBe(true);
    expect(accountMatches(account, 'ana.p')).toBe(true);
    expect(accountMatches(account, '1700000001')).toBe(true);
    expect(accountMatches(account, 'otro')).toBe(false);
    expect(accountMatches(account, '  ')).toBe(true);
  });
});

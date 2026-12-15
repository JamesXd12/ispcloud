/**
 * Cálculos derivados que comparten dashboard, clientes y cortes.
 * Mantenerlos aquí evita que cada página reinvente la regla de "pendiente de corte".
 */
import { useMemo } from 'react';
import { daysFromToday, normalize } from '@/lib/format';
import { useAppData } from '@/lib/useAppData';
import type { AppData } from '@/lib/repository';
import type { Customer, Plan, Service } from '@/types';

export interface CustomerAccount {
  customer: Customer;
  plan?: Plan;
  services: Service[];
  /** Saldo pendiente sumando facturas no pagadas menos abonos. */
  debt: number;
  overdueInvoices: number;
  /** Días desde el vencimiento más antiguo sin pagar (0 si no hay vencidas). */
  daysOverdue: number;
  hasPendingPayment: boolean;
  /** Activo con facturas vencidas o fecha de corte cumplida y deuda: candidato a suspensión. */
  pendingCut: boolean;
}

export function buildAccounts(data: AppData): CustomerAccount[] {
  const planById = new Map(data.plans.map(plan => [plan.id, plan]));
  return data.customers.map(customer => {
    const invoices = data.invoices.filter(invoice => invoice.customerId === customer.id && invoice.status !== 'pagada');
    const debt = invoices.reduce((sum, invoice) => {
      const paid = data.payments.filter(payment => payment.invoiceId === invoice.id).reduce((acc, payment) => acc + payment.amount, 0);
      return sum + Math.max(0, invoice.amount - paid);
    }, 0);
    const overdue = invoices.filter(invoice => invoice.status === 'vencida');
    const oldestDue = overdue.map(invoice => invoice.dueDate).filter((date): date is string => Boolean(date)).sort()[0];
    const cutDateReached = customer.nextCutDate ? daysFromToday(customer.nextCutDate) <= 0 : false;
    return {
      customer,
      plan: planById.get(customer.planId),
      services: data.services.filter(service => service.customerId === customer.id),
      debt,
      overdueInvoices: overdue.length,
      daysOverdue: oldestDue ? Math.max(0, -daysFromToday(oldestDue)) : 0,
      hasPendingPayment: debt > 0,
      pendingCut: customer.status === 'activo' && debt > 0 && (overdue.length > 0 || cutDateReached),
    };
  });
}

export function useAccounts() {
  const data = useAppData();
  return useMemo(() => buildAccounts(data), [data]);
}

/** Texto en el que busca el listado de clientes: nombre, código, identificación, teléfono y datos de conexión. */
export function accountMatches(account: CustomerAccount, query: string) {
  const q = normalize(query);
  if (!q) return true;
  const { customer, services } = account;
  return [customer.name, customer.code, customer.identification ?? '', customer.phone, customer.address ?? '', customer.city,
    ...services.flatMap(service => [service.ip, service.onu, service.serial ?? '', service.pppoeUser ?? ''])]
    .some(value => normalize(value).includes(q));
}

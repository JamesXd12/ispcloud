/**
 * Libro único de movimientos: une los pagos de facturas con los ingresos y
 * gastos registrados a mano, para que Finanzas tenga una sola lista y un solo
 * cálculo de "entró / salió / quedó".
 */
import { expenseCategory, movementKind } from '@/lib/labels';
import type { AppData } from '@/lib/repository';
import type { FinancialExpense, MovementKind, PaymentMethod } from '@/types';

export const paymentMethods: PaymentMethod[] = ['Efectivo', 'Transferencia', 'Tarjeta'];

export interface Movement {
  id: string;
  kind: MovementKind;
  /** `pago` viene de Cobros (no se edita aquí); `manual` se registró en Finanzas. */
  source: 'pago' | 'manual';
  date: string;
  concept: string;
  category: string;
  method: PaymentMethod;
  amount: number;
  customerId?: string;
  record?: FinancialExpense;
}

export function buildMovements(data: Pick<AppData, 'payments' | 'expenses' | 'customers'>): Movement[] {
  const nameOf = (id: string) => data.customers.find(customer => customer.id === id)?.name ?? 'Cliente';
  const fromPayments: Movement[] = data.payments.map(payment => ({
    id: payment.id, kind: 'ingreso', source: 'pago', date: payment.date, concept: nameOf(payment.customerId),
    category: 'Pago de internet', method: payment.method, amount: payment.amount, customerId: payment.customerId,
  }));
  const manual: Movement[] = data.expenses.map(expense => ({
    id: expense.id, kind: movementKind(expense), source: 'manual', date: expense.date, concept: expense.description,
    category: expenseCategory[expense.category]?.label ?? 'Otros', method: expense.method, amount: expense.amount, record: expense,
  }));
  return [...fromPayments, ...manual].sort((a, b) => b.date.localeCompare(a.date));
}

export interface Totals { income: number; expense: number; net: number }

export function totals(movements: Movement[]): Totals {
  const income = movements.filter(item => item.kind === 'ingreso').reduce((sum, item) => sum + item.amount, 0);
  const expense = movements.filter(item => item.kind === 'egreso').reduce((sum, item) => sum + item.amount, 0);
  return { income, expense, net: income - expense };
}

/** Exporta en CSV (separado por `;` para que Excel en español lo abra en columnas). */
export function downloadMovementsCsv(movements: Movement[], fileName: string) {
  const escape = (value: string) => `"${value.replace(/"/g, '""')}"`;
  const lines = [
    ['Fecha', 'Tipo', 'Categoría', 'Concepto', 'Forma de pago', 'Monto'].join(';'),
    ...movements.map(item => [item.date, item.kind === 'ingreso' ? 'Ingreso' : 'Egreso', escape(item.category), escape(item.concept), item.method,
      (item.kind === 'ingreso' ? item.amount : -item.amount).toFixed(2).replace('.', ',')].join(';')),
  ];
  const blob = new Blob([`﻿${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement('a'), { href: url, download: fileName });
  link.click();
  URL.revokeObjectURL(url);
}

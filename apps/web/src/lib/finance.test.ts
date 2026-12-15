import { describe, expect, it } from 'vitest';
import { buildMovements, totals } from '@/lib/finance';

describe('libro de movimientos', () => {
  const movements = buildMovements({
    customers: [{ id: 'a', code: 'CL-1', name: 'Ana', phone: '0991234567', city: 'Quito', planId: 'p1', status: 'activo' }],
    payments: [{ id: 'pay', invoiceId: 'i1', customerId: 'a', method: 'Efectivo', amount: 25, date: '2026-12-10' }],
    expenses: [
      { id: 'e1', date: '2026-12-12', category: 'equipos', description: 'ONU de repuesto', amount: 40, method: 'Transferencia' },
      { id: 'e2', kind: 'ingreso', date: '2026-12-11', category: 'instalacion', description: 'Instalación', amount: 30, method: 'Efectivo' },
    ],
  });

  it('une pagos y movimientos manuales, del más reciente al más antiguo', () => {
    expect(movements.map(item => [item.id, item.kind, item.source])).toEqual([
      ['e1', 'egreso', 'manual'], ['e2', 'ingreso', 'manual'], ['pay', 'ingreso', 'pago']]);
    expect(movements[2].concept).toBe('Ana');
    expect(movements[0].category).toBe('Equipos y materiales');
  });

  it('un movimiento manual sin tipo cuenta como egreso (datos guardados antes de "otros ingresos")', () => {
    expect(totals(movements)).toEqual({ income: 55, expense: 40, net: 15 });
  });
});

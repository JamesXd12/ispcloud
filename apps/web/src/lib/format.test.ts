import { afterEach, describe, expect, it, vi } from 'vitest';
import { addDays, billingMonths, daysFromToday, localDateInput, money, normalize, whatsappUrl } from '@/lib/format';

afterEach(() => vi.useRealTimers());

describe('formatos', () => {
  it('dinero con signo menos tipográfico y sin "-0"', () => {
    expect(money(12.5)).toBe('$12.50');
    expect(money(-3)).toBe('−$3.00');
    expect(money(-0.001)).toBe('$0.00');
  });

  it('teléfonos', () => {
    expect(whatsappUrl('099 123 4567')).toBe('https://wa.me/593991234567');
  });

  it('meses para facturar cruzan el cambio de año', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 31, 12));
    expect(billingMonths(3)).toEqual(['2027-01', '2026-12', '2026-11']);
  });

  it('búsqueda sin tildes ni mayúsculas', () => {
    expect(normalize('  José PÉREZ ')).toBe('jose perez');
  });

  it('días respecto a hoy', () => {
    expect(daysFromToday(localDateInput())).toBe(0);
    expect(daysFromToday(localDateInput(addDays(new Date(), -3)))).toBe(-3);
    expect(daysFromToday(localDateInput(addDays(new Date(), 2)))).toBe(2);
  });
});

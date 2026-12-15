import { afterEach, describe, expect, it, vi } from 'vitest';
import { addDays, daysFromToday, formatDuration, formatPhone, localDateInput, metric, money, normalize, timeAgo, whatsappUrl } from '@/lib/format';

afterEach(() => vi.useRealTimers());

describe('formatos', () => {
  it('dinero con signo menos tipográfico y sin "-0"', () => {
    expect(money(12.5)).toBe('$12.50');
    expect(money(-3)).toBe('−$3.00');
    expect(money(-0.001)).toBe('$0.00');
  });

  it('teléfonos', () => {
    expect(formatPhone('593991234567')).toBe('+593 99 123 4567');
    expect(formatPhone('51987654321')).toBe('+51987654321');
    expect(whatsappUrl('099 123 4567')).toBe('https://wa.me/593991234567');
  });

  it('duraciones como las del backend', () => {
    expect(formatDuration(45)).toBe('45 s');
    expect(formatDuration(-5)).toBe('0 s');
    expect(formatDuration(240)).toBe('4 min');
    expect(formatDuration(3900)).toBe('1 h 5 min');
    expect(formatDuration(2 * 86_400 + 3 * 3600)).toBe('2 d 3 h');
  });

  it('tiempo transcurrido', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-14T15:00:00Z'));
    expect(timeAgo('2026-12-14T14:59:55Z')).toBe('ahora');
    expect(timeAgo('2026-12-14T14:57:00Z')).toBe('hace 3 min');
  });

  it('métricas sin dato se muestran como guion, nunca como 0', () => {
    expect(metric(null, 'ms')).toBe('—');
    expect(metric(undefined, '%')).toBe('—');
    expect(metric(0, 'ms')).toBe('0 ms');
    expect(metric(12.345, 'ms')).toBe('12,3 ms');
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

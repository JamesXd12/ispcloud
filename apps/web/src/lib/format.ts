export const money = (n: number) => `${n < -0.004 ? '−' : ''}$${Math.abs(n).toFixed(2)}`;
export const total = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

export function whatsappUrl(phone: string) {
  const digits = phone.replace(/\D/g, '');
  const international = digits.startsWith('0') ? `593${digits.slice(1)}` : digits;
  return `https://wa.me/${international}`;
}

export function localDateInput(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDays(date: Date, days: number) {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);
  return copy;
}

/** Diferencia en días entre una fecha YYYY-MM-DD y hoy (negativo = pasado). */
export function daysFromToday(isoDate: string) {
  const target = new Date(`${isoDate.slice(0, 10)}T00:00:00`);
  const today = new Date(`${localDateInput()}T00:00:00`);
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

export function formatDate(isoDate?: string, options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }) {
  if (!isoDate) return '—';
  return new Date(`${isoDate.slice(0, 10)}T00:00:00`).toLocaleDateString('es-EC', options);
}

export function formatDateTime(isoDateTime: string) {
  const [date, time] = isoDateTime.split('T');
  return `${formatDate(date)}${time ? ` · ${time.slice(0, 5)}` : ''}`;
}

/** "Hoy", "Mañana", "Ayer" o fecha corta. */
export function relativeDay(isoDate: string) {
  const diff = daysFromToday(isoDate);
  if (diff === 0) return 'Hoy';
  if (diff === 1) return 'Mañana';
  if (diff === -1) return 'Ayer';
  return formatDate(isoDate, { weekday: 'short', day: 'numeric', month: 'short' });
}

export const formatPeriod = (period: string) => formatDate(`${period}-01`, { month: 'long', year: 'numeric' });

/** Normaliza texto para búsquedas: minúsculas y sin tildes. */
export const normalize = (value: string) => value.toLocaleLowerCase('es').normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]?.toUpperCase()).join('');

/** Fecha ISO del backend (UTC, termina en Z) → "14 dic 2026 · 15:30" en hora local. */
export function formatUtc(iso: string) {
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, '0');
  return formatDateTime(`${localDateInput(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}`);
}

export const currentPeriod = () => localDateInput().slice(0, 7);

/** Meses para elegir: el siguiente, el actual y los anteriores hasta completar `count`. */
export function billingMonths(count: number) {
  const now = new Date();
  return Array.from({ length: count }, (_, index) => localDateInput(new Date(now.getFullYear(), now.getMonth() + 1 - index, 1)).slice(0, 7));
}

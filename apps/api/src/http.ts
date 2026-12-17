import type { Context } from 'hono';

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
}

export interface Identity { userId: string; tenantId: string; sessionId: string; user: Record<string, unknown>; role: string; platformAdmin: boolean }
export type AppEnv = { Bindings: Env; Variables: { identity: Identity } };
export type AppContext = Context<AppEnv>;

export const jsonError = (context: AppContext, status: 400 | 401 | 403 | 404 | 409 | 413 | 429 | 500, detail: string) => context.json({ detail }, status);
export const fieldError = (context: AppContext, status: 400 | 409, detail: string, fields: Record<string, string>) => context.json({ detail, fields }, status);

export function sameOrigin(context: AppContext) {
  const origin = context.req.header('Origin');
  return Boolean(origin && origin === new URL(context.req.url).origin);
}

export function mapRole(role: string): 'admin' | 'operador' | 'lectura' {
  return role === 'owner' || role === 'admin' ? 'admin' : role === 'operator' ? 'operador' : 'lectura';
}

export const isUniqueError = (error: unknown) => String(error).includes('UNIQUE constraint failed');
export const isForeignKeyError = (error: unknown) => String(error).includes('FOREIGN KEY constraint failed');

export type Row = Record<string, unknown>;
export const nowSeconds = () => Math.floor(Date.now() / 1000);

/** Fecha local de los ISP (Ecuador): en UTC el día cambiaría a las 19:00 y movería cobros y vencimientos. */
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Guayaquil', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

export const dollars = (cents: unknown) => Number(cents ?? 0) / 100;
export const cents = (amount: number) => Math.round(amount * 100);
export const isPeriod = (value: unknown): value is string => typeof value === 'string' && /^20\d{2}-(0[1-9]|1[0-2])$/.test(value);
export function isDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^20\d{2}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

export async function readBody(context: AppContext): Promise<Row> {
  const body: unknown = await context.req.json().catch(() => null);
  return body && typeof body === 'object' && !Array.isArray(body) ? body as Row : {};
}

/** Lee campos de una petición y junta los errores por campo, para mostrarlos todos a la vez. */
export class Input {
  readonly errors: Record<string, string> = {};
  constructor(private readonly body: Row) {}
  has(key: string) { return Object.hasOwn(this.body, key); }
  get invalid() { return Object.keys(this.errors).length > 0; }
  private fail(key: string, message: string) { this.errors[key] = message; }

  required(key: string, max: number, message: string) {
    const raw = this.body[key];
    const value = typeof raw === 'string' ? raw.trim() : '';
    if (!value || value.length > max) this.fail(key, value ? `Máximo ${max} caracteres.` : message);
    return value;
  }
  optional(key: string, max: number): string | null {
    const value = this.body[key];
    if (value === null || value === undefined) return null;
    if (typeof value !== 'string' || value.trim().length > max) { this.fail(key, `Máximo ${max} caracteres.`); return null; }
    return value.trim() || null;
  }
  number(key: string, min: number, max: number, message: string) {
    const value = this.body[key];
    if (typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max) return value;
    this.fail(key, message);
    return min;
  }
  oneOf<V extends string>(key: string, values: readonly V[], message: string): V {
    const value = this.body[key];
    if (values.includes(value as V)) return value as V;
    this.fail(key, message);
    return values[0];
  }
  date(key: string) {
    const value = this.body[key];
    if (isDate(value)) return value;
    this.fail(key, 'Elige una fecha válida.');
    return '';
  }
}

/** `SET` de una actualización parcial. Las columnas son constantes del código, nunca texto del usuario. */
export function assignments(values: Row, firstIndex: number) {
  const columns = Object.keys(values);
  return { sql: columns.map((column, index) => `${column} = ?${firstIndex + index}`).join(', '), values: Object.values(values) };
}

/** Importación y exportación de clientes en CSV. Ambas usan las mismas columnas. */
import { parseCsv } from '@/lib/csv';
import { normalize } from '@/lib/format';
import { isValidEcuadorId, isValidEcuadorPhone, isValidEcuadorRuc } from '@/lib/validation';
import type { Customer, CustomerStatus, Plan } from '@/types';

export const CUSTOMER_COLUMNS = ['Nombre', 'Celular', 'Cédula o RUC', 'Correo', 'Ciudad', 'Dirección', 'Sector', 'Plan', 'Estado', 'Fecha límite', 'Etiquetas'];

type Field = 'name' | 'phone' | 'identification' | 'email' | 'city' | 'address' | 'sector' | 'plan' | 'status' | 'nextCutDate' | 'tags';
const ALIASES: Record<Field, string[]> = {
  name: ['nombre', 'nombres', 'cliente', 'nombre o razon social', 'razon social', 'nombre completo'],
  phone: ['celular', 'telefono', 'movil', 'whatsapp'],
  identification: ['cedula o ruc', 'cedula', 'ruc', 'identificacion', 'cedula/ruc'],
  email: ['correo', 'email', 'correo electronico'],
  city: ['ciudad', 'canton'],
  address: ['direccion', 'domicilio'],
  sector: ['sector', 'barrio', 'zona'],
  plan: ['plan', 'servicio'],
  status: ['estado'],
  nextCutDate: ['fecha limite', 'fecha limite de pago', 'fecha de corte', 'fecha de pago'],
  tags: ['etiquetas', 'etiqueta'],
};
const STATUSES: Record<string, CustomerStatus> = { '': 'activo', activo: 'activo', suspendido: 'suspendido', cortado: 'suspendido', pendiente: 'pendiente' };

export interface ImportResult { customers: Omit<Customer, 'id' | 'code'>[]; errors: { line: number; message: string }[] }

/** Excel borra el cero inicial de celulares y cédulas al tratarlos como números: se repone si el resultado es válido. */
const restoreZero = (value: string, valid: (candidate: string) => boolean) => !valid(value) && valid(`0${value}`) ? `0${value}` : value;

/** Acepta 2026-12-31 y 31/12/2026. */
function parseDate(value: string) {
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value) ?? /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
  if (!match) return null;
  const [year, month, day] = value.includes('/') ? [match[3], match[2], match[1]] : [match[1], match[2], match[3]];
  const iso = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  const date = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso) ? iso : null;
}

const duplicateKeys = (customer: { name: string; phone: string; identification?: string }) =>
  [customer.identification ? `id:${customer.identification}` : '', `np:${normalize(customer.name)}|${customer.phone.replace(/\D/g, '').slice(-9)}`].filter(Boolean);

/** Valida cada fila por separado: las correctas se pueden importar aunque otras tengan errores. */
export function readCustomersCsv(text: string, plans: Plan[], existing: Customer[]): ImportResult {
  const [header, ...rows] = parseCsv(text);
  if (!header) return { customers: [], errors: [{ line: 1, message: 'El archivo está vacío.' }] };
  const titles = header.cells.map(normalize);
  const column = Object.fromEntries((Object.keys(ALIASES) as Field[]).map(field => [field, titles.findIndex(title => ALIASES[field].includes(title))])) as Record<Field, number>;
  const missing = ([['name', 'Nombre'], ['phone', 'Celular'], ['city', 'Ciudad']] as const).filter(([field]) => column[field] < 0).map(([, label]) => label);
  if (missing.length) return { customers: [], errors: [{ line: header.line, message: `Faltan columnas en la primera fila: ${missing.join(', ')}.` }] };

  const planIds = new Map(plans.map(plan => [normalize(plan.name), plan.id]));
  const seen = new Set(existing.flatMap(duplicateKeys));
  const result: ImportResult = { customers: [], errors: [] };
  rows.forEach(({ line, cells }) => {
    const get = (field: Field) => column[field] < 0 ? '' : cells[column[field]] ?? '';
    const name = get('name');
    const phone = restoreZero(get('phone'), isValidEcuadorPhone);
    const identification = restoreZero(get('identification'), value => isValidEcuadorId(value) || isValidEcuadorRuc(value));
    const planName = get('plan');
    const status = STATUSES[normalize(get('status'))];
    const cutDate = get('nextCutDate');
    const nextCutDate = cutDate ? parseDate(cutDate) : undefined;
    const problems = [
      !name && 'falta el nombre',
      !isValidEcuadorPhone(phone) && 'el celular no es válido',
      !get('city') && 'falta la ciudad',
      identification && !isValidEcuadorId(identification) && !isValidEcuadorRuc(identification) && 'la cédula o RUC no es válida',
      planName && !planIds.has(normalize(planName)) && `no existe el plan «${planName}»`,
      !status && 'el estado debe ser activo, suspendido o pendiente',
      nextCutDate === null && 'la fecha debe ser como 31/12/2026',
    ].filter((problem): problem is string => Boolean(problem));
    const keys = duplicateKeys({ name, phone, identification });
    if (!problems.length && keys.some(key => seen.has(key))) problems.push('ya existe ese cliente');
    if (problems.length) { result.errors.push({ line, message: `${name || 'Sin nombre'}: ${problems.join(', ')}.` }); return; }
    keys.forEach(key => seen.add(key));
    result.customers.push({
      name, phone, city: get('city'), planId: planIds.get(normalize(planName)) ?? '', status, identification: identification || undefined,
      email: get('email') || undefined, address: get('address') || undefined, sector: get('sector') || undefined,
      nextCutDate: nextCutDate ?? undefined, tags: get('tags').split(',').map(tag => tag.trim()).filter(Boolean),
    });
  });
  if (!rows.length) result.errors.push({ line: header.line, message: 'El archivo solo tiene la fila de títulos.' });
  return result;
}

export function customersToCsv(customers: Customer[], plans: Plan[]): string[][] {
  const planNames = new Map(plans.map(plan => [plan.id, plan.name]));
  return [CUSTOMER_COLUMNS, ...customers.map(customer => [customer.name, customer.phone, customer.identification ?? '', customer.email ?? '', customer.city,
    customer.address ?? '', customer.sector ?? '', planNames.get(customer.planId) ?? '', customer.status, customer.nextCutDate ?? '', customer.tags?.join(', ') ?? ''])];
}

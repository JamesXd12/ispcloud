/** Importación y exportación de clientes en CSV. Ambas usan las mismas columnas. */
import { parseCsv } from '@/lib/csv';
import { normalize } from '@/lib/format';
import type { Customer, CustomerInput, CustomerStatus, Plan } from '@/types';

export const CUSTOMER_COLUMNS = ['Nombre', 'Teléfono', 'Plan', 'Día de corte', 'Estado', 'Dirección', 'Referencia', 'Notas'];

/** Las últimas columnas vienen de archivos de otras versiones: se suman a la dirección o a las notas. */
const ALIASES = {
  name: ['nombre', 'nombres', 'cliente', 'nombre o razon social', 'razon social', 'nombre completo'],
  phone: ['telefono', 'celular', 'movil', 'whatsapp'],
  plan: ['plan', 'servicio'],
  cutDay: ['dia de corte', 'corte', 'dia de pago', 'fecha limite', 'fecha de corte', 'fecha de pago'],
  status: ['estado'],
  address: ['direccion', 'domicilio'],
  reference: ['referencia'],
  notes: ['notas', 'observaciones'],
  sector: ['sector', 'barrio', 'zona'],
  city: ['ciudad', 'canton'],
  identification: ['cedula o ruc', 'cedula', 'ruc', 'identificacion', 'cedula/ruc'],
  email: ['correo', 'email', 'correo electronico'],
} as const;
type Field = keyof typeof ALIASES;
const STATUSES: Record<string, CustomerStatus> = { '': 'activo', activo: 'activo', cortado: 'cortado', suspendido: 'cortado' };

export interface ImportResult { customers: CustomerInput[]; errors: { line: number; message: string }[] }

/** Excel borra el cero inicial de los celulares al tratarlos como números. */
const restoreZero = (phone: string) => /^9\d{8}$/.test(phone) ? `0${phone}` : phone;
const isPhone = (phone: string) => /^[\d\s()+.-]+$/.test(phone) && /^\d{7,15}$/.test(phone.replace(/\D/g, ''));

/** Día del mes: "15", "15/12/2026" o "2026-12-15". Vacío usa el día 5. */
function parseCutDay(value: string) {
  if (!value) return 5;
  const match = /^(\d{1,2})$/.exec(value) ?? /^(\d{1,2})\/\d{1,2}\/\d{4}$/.exec(value) ?? /^\d{4}-\d{1,2}-(\d{1,2})$/.exec(value);
  const day = match ? Number(match[1]) : 0;
  return day >= 1 && day <= 31 ? day : null;
}

const duplicateKey = ({ name, phone }: { name: string; phone: string }) => `${normalize(name)}|${phone.replace(/\D/g, '').slice(-9)}`;

/** Valida cada fila por separado: las correctas se pueden importar aunque otras tengan errores. */
export function readCustomersCsv(text: string, plans: Plan[], existing: Customer[]): ImportResult {
  const [header, ...rows] = parseCsv(text);
  if (!header) return { customers: [], errors: [{ line: 1, message: 'El archivo está vacío.' }] };
  const titles = header.cells.map(normalize);
  const column = Object.fromEntries((Object.keys(ALIASES) as Field[]).map(field => [field, titles.findIndex(title => (ALIASES[field] as readonly string[]).includes(title))])) as Record<Field, number>;
  const missing = ([['name', 'Nombre'], ['phone', 'Teléfono']] as const).filter(([field]) => column[field] < 0).map(([, label]) => label);
  if (missing.length) return { customers: [], errors: [{ line: header.line, message: `Faltan columnas en la primera fila: ${missing.join(', ')}.` }] };

  const planIds = new Map(plans.map(plan => [normalize(plan.name), plan.id]));
  const seen = new Set(existing.map(duplicateKey));
  const result: ImportResult = { customers: [], errors: [] };
  rows.forEach(({ line, cells }) => {
    const get = (field: Field) => column[field] < 0 ? '' : cells[column[field]] ?? '';
    const join = (values: string[], separator: string) => values.filter(Boolean).join(separator) || null;
    const name = get('name');
    const phone = restoreZero(get('phone'));
    const planName = get('plan');
    const status = STATUSES[normalize(get('status'))];
    const cutDay = parseCutDay(get('cutDay'));
    const problems = [
      !name && 'falta el nombre',
      !isPhone(phone) && 'el teléfono no es válido',
      planName && !planIds.has(normalize(planName)) && `no existe el plan «${planName}»`,
      !status && 'el estado debe ser activo o cortado',
      cutDay === null && 'el día de corte debe ir de 1 a 31',
    ].filter((problem): problem is string => Boolean(problem));
    const key = duplicateKey({ name, phone });
    if (!problems.length && seen.has(key)) problems.push('ya existe ese cliente');
    if (problems.length) { result.errors.push({ line, message: `${name || 'Sin nombre'}: ${problems.join(', ')}.` }); return; }
    seen.add(key);
    result.customers.push({
      name, phone, planId: planIds.get(normalize(planName)) ?? null, status, cutDay: cutDay ?? 5, lat: null, lng: null, reference: get('reference') || null,
      address: join([get('address'), get('sector'), get('city')], ', '),
      notes: join([get('notes'), get('identification') && `Cédula/RUC: ${get('identification')}`, get('email') && `Correo: ${get('email')}`], '\n'),
    });
  });
  if (!rows.length) result.errors.push({ line: header.line, message: 'El archivo solo tiene la fila de títulos.' });
  return result;
}

export const customersToCsv = (customers: Customer[]): string[][] => [CUSTOMER_COLUMNS, ...customers.map(customer => [
  customer.name, customer.phone, customer.planName ?? '', String(customer.cutDay), customer.status, customer.address ?? '', customer.reference ?? '', customer.notes ?? '',
])];

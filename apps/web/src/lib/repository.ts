/**
 * Repositorio demo: guarda los datos en memoria y en localStorage.
 * Es la única puerta de escritura de la app; cuando exista una API, estas
 * funciones se reemplazan por llamadas HTTP sin tocar las páginas.
 */
import * as seed from '@/data/mock';
import { fileStorage } from '@/lib/fileStorage';
import { nowIsoMinutes } from '@/lib/format';
import { apiRequest } from '@/api/client';
import { notify } from '@/components/Toast';
import type { ActivityType, CashClosure, Customer, CustomerActivity, CustomerAttachment, CustomerNote, CutEvent, FinancialExpense, Invoice, NetworkDevice, Payment, Plan, Service, Task } from '@/types';

export interface AppData {
  customers: Customer[];
  services: Service[];
  invoices: Invoice[];
  payments: Payment[];
  plans: Plan[];
  tasks: Task[];
  cutEvents: CutEvent[];
  networkDevices: NetworkDevice[];
  expenses: FinancialExpense[];
  cashClosures: CashClosure[];
  /** Expediente del cliente: notas, metadatos de archivos y registro de cambios. */
  customerNotes: CustomerNote[];
  attachments: CustomerAttachment[];
  customerActivity: CustomerActivity[];
}

/** Usuario actual de la demo (no hay login todavía). */
export const CURRENT_USER_NAME = 'Administrador';

/** Cambia la versión cuando el modelo de datos cambie para descartar datos viejos del navegador. */
const STORAGE_KEY = 'isp-cloud-demo-v3';
const listeners = new Set<() => void>();
const CLOUD_MODE = import.meta.env.PROD;
const emptyData = (): AppData => ({
  customers: [], services: [], invoices: [], payments: [], plans: [], tasks: [], cutEvents: [], networkDevices: [],
  expenses: [], cashClosures: [], customerNotes: [], attachments: [], customerActivity: [],
});
const copyInitialData = (): AppData => ({
  customers: [...seed.customers], services: [...seed.services], invoices: [...seed.invoices],
  payments: [...seed.payments], plans: [...seed.plans], tasks: [...seed.tasks],
  cutEvents: [...seed.cutEvents], networkDevices: [...seed.networkDevices],
  expenses: [...seed.expenses], cashClosures: [...seed.cashClosures],
  customerNotes: [...seed.customerNotes], attachments: [], customerActivity: [],
});

function loadData(): AppData {
  if (typeof window === 'undefined') return copyInitialData();
  try {
    window.localStorage.removeItem('isp-cloud-demo-v1');
    const saved = window.localStorage.getItem(STORAGE_KEY) ?? window.localStorage.getItem('isp-cloud-demo-v2');
    if (!saved) return copyInitialData();
    const parsed = JSON.parse(saved) as Partial<AppData>;
    const initial = copyInitialData();
    // Los datos guardados antes del expediente no tienen ubicación: se completa desde los datos de ejemplo.
    const customers = parsed.customers?.map(customer => customer.lat !== undefined ? customer : { ...seed.customers.find(item => item.id === customer.id), ...customer });
    return {
      ...initial, ...parsed, customers: customers ?? initial.customers,
      expenses: parsed.expenses ?? initial.expenses, cashClosures: parsed.cashClosures ?? [],
      customerNotes: parsed.customerNotes ?? initial.customerNotes, attachments: parsed.attachments ?? [], customerActivity: parsed.customerActivity ?? [],
    };
  } catch {
    return copyInitialData();
  }
}

let data = CLOUD_MODE ? emptyData() : loadData();
let cloudWriteQueue = Promise.resolve();

export const getAppData = (): AppData => data;
export const subscribeToAppData = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Reemplaza el estado inicial de nube con los datos del tenant autenticado. */
export function hydrateCloudData(next: AppData) {
  data = next;
  listeners.forEach(listener => listener());
}

function commit(next: AppData) {
  data = next;
  if (CLOUD_MODE) {
    cloudWriteQueue = cloudWriteQueue.then(() => apiRequest<void>('/api/app-data', { method: 'PUT', body: next }))
      .catch(() => { notify('No se pudo guardar en la nube. Revisa tu conexión y vuelve a intentar.', 'bad'); });
  } else {
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); } catch { /* La sesión sigue funcionando aunque el navegador no permita guardar. */ }
  }
  listeners.forEach(listener => listener());
}

/** Inserta o reemplaza por id, dejando los nuevos al inicio. */
function upsert<T extends { id: string }>(items: T[], item: T): T[] {
  return items.some(current => current.id === item.id) ? items.map(current => current.id === item.id ? item : current) : [item, ...items];
}

const nowIso = () => nowIsoMinutes();

/** Agrega una entrada al historial del cliente dentro del mismo cambio. */
function withActivity(next: AppData, customerId: string, type: ActivityType, text: string): AppData {
  const entry: CustomerActivity = { id: newId('act'), customerId, type, text, date: nowIso(), user: CURRENT_USER_NAME };
  return { ...next, customerActivity: [entry, ...next.customerActivity] };
}

export function saveCustomer(customer: Customer) {
  const exists = data.customers.some(item => item.id === customer.id);
  commit(withActivity({ ...data, customers: upsert(data.customers, customer) }, customer.id, 'perfil', exists ? 'Datos del perfil actualizados' : 'Cliente registrado'));
}

/** Guarda dirección, sector, referencia y coordenadas del cliente. */
export function saveCustomerLocation(customerId: string, location: Pick<Customer, 'address' | 'sector' | 'reference' | 'lat' | 'lng'>) {
  const customers = data.customers.map(customer => customer.id === customerId ? { ...customer, ...location } : customer);
  const text = location.lat !== undefined && location.lng !== undefined ? `Ubicación actualizada (${location.lat.toFixed(5)}, ${location.lng.toFixed(5)})` : 'Dirección actualizada';
  commit(withActivity({ ...data, customers }, customerId, 'ubicacion', text));
}

export function saveCustomerNote(note: CustomerNote) {
  const exists = data.customerNotes.some(item => item.id === note.id);
  commit(withActivity({ ...data, customerNotes: upsert(data.customerNotes, note) }, note.customerId, 'nota', exists ? 'Nota editada' : 'Nota agregada'));
}

export function deleteCustomerNote(note: CustomerNote) {
  commit(withActivity({ ...data, customerNotes: data.customerNotes.filter(item => item.id !== note.id) }, note.customerId, 'nota', 'Nota eliminada'));
}

/** Registra los metadatos de un archivo ya guardado en `fileStorage`. */
export function saveAttachment(attachment: CustomerAttachment, logText?: string) {
  const next = { ...data, attachments: upsert(data.attachments, attachment) };
  commit(logText ? withActivity(next, attachment.customerId, attachment.kind, logText) : next);
}

export function deleteAttachmentRecord(attachment: CustomerAttachment) {
  const label = attachment.kind === 'foto' ? 'Fotografía eliminada' : 'Documento eliminado';
  commit(withActivity({ ...data, attachments: data.attachments.filter(item => item.id !== attachment.id) }, attachment.customerId, attachment.kind, `${label}: ${attachment.name}`));
}
export const saveService = (service: Service) => commit({ ...data, services: upsert(data.services, service) });
export const savePlan = (plan: Plan) => commit({ ...data, plans: upsert(data.plans, plan) });
export const saveTask = (task: Task) => commit({ ...data, tasks: upsert(data.tasks, task) });
export const deleteTask = (taskId: string) => commit({ ...data, tasks: data.tasks.filter(task => task.id !== taskId) });
export const saveExpense = (expense: FinancialExpense) => commit({ ...data, expenses: upsert(data.expenses, expense) });
export const deleteExpense = (expenseId: string) => commit({ ...data, expenses: data.expenses.filter(expense => expense.id !== expenseId) });

export function saveCashClosure(closure: CashClosure) {
  const existing = data.cashClosures.find(item => item.date === closure.date);
  const saved = existing ? { ...closure, id: existing.id } : closure;
  commit({ ...data, cashClosures: upsert(data.cashClosures, saved).sort((a, b) => b.date.localeCompare(a.date)) });
}

export function savePayment(payment: Payment) {
  const nextPayments = upsert(data.payments, payment);
  const paidTotal = nextPayments.filter(item => item.invoiceId === payment.invoiceId).reduce((sum, item) => sum + item.amount, 0);
  const invoices = data.invoices.map(item => item.id === payment.invoiceId
    ? { ...item, status: paidTotal >= item.amount ? 'pagada' as const : item.status === 'pagada' ? 'pendiente' as const : item.status }
    : item);
  commit({ ...data, invoices, payments: nextPayments });
}

/** Cambia el estado del cliente y deja constancia en el historial de cortes. */
export function recordCutEvent(event: CutEvent) {
  const status = event.type === 'suspension' ? 'suspendido' as const : 'activo' as const;
  commit({
    ...data,
    customers: data.customers.map(customer => customer.id === event.customerId ? { ...customer, status } : customer),
    cutEvents: [event, ...data.cutEvents],
  });
}

/** Restaura los datos de ejemplo (útil para volver a probar la demo). */
export function resetDemoData() {
  commit(copyInitialData());
  fileStorage.clear().catch(() => { /* Si IndexedDB no está disponible no hay archivos que borrar. */ });
}

export function newId(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function nextCustomerCode() {
  const max = data.customers.reduce((highest, customer) => Math.max(highest, Number(customer.code?.replace(/\D/g, '')) || 0), 0);
  return `CL-${String(max + 1).padStart(4, '0')}`;
}

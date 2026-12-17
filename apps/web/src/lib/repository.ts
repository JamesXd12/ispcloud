/**
 * Repositorio demo: guarda los datos en memoria y en localStorage.
 * Es la única puerta de escritura de la app; cuando exista una API, estas
 * funciones se reemplazan por llamadas HTTP sin tocar las páginas.
 */
import * as seed from '@/data/mock';
import { fileStorage } from '@/lib/fileStorage';
import { nowIsoMinutes } from '@/lib/format';
import { ApiError, apiRequest, getSessionTenant } from '@/api/client';
import { settleInvoices } from '@/lib/billing';
import { mergeChanges } from '@/lib/mergeChanges';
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

/** Quién firma notas, pagos e historial y si su rol puede guardar; lo fija `AuthProvider` al iniciar sesión. */
let currentUserName = 'Administrador';
let canWrite = true;
export const getCurrentUserName = () => currentUserName;
export const setCurrentUser = (name: string, writable: boolean) => { currentUserName = name; canWrite = writable; };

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

let data = CLOUD_MODE ? emptyData() : withCurrentStatuses(loadData());
let cloudWriteQueue = Promise.resolve();
/** Último estado que se sabe guardado en la nube y su versión: base para detectar y combinar cambios ajenos. */
let synced = data;
let cloudVersion = 0;
/** Empresa a la que pertenecen los datos en memoria: se guardan solo en ella. */
let cloudTenant: string | null = null;
const MAX_SAVE_ATTEMPTS = 4;

export interface CloudSnapshot { tenantId: string; version: number; data: AppData }

export const getAppData = (): AppData => data;
export const subscribeToAppData = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Datos con el estado de las facturas al día (pagadas y vencidas). */
function withCurrentStatuses(next: AppData): AppData {
  const invoices = settleInvoices(next.invoices, next.payments);
  return invoices === next.invoices ? next : { ...next, invoices };
}

/** Reemplaza el estado inicial de nube con los datos del tenant autenticado. */
export function hydrateCloudData(next: CloudSnapshot) {
  // Respuesta que llegó después de cambiar de empresa en esta pestaña.
  if (next.tenantId !== getSessionTenant()) return;
  cloudTenant = next.tenantId;
  data = synced = withCurrentStatuses(next.data);
  cloudVersion = next.version;
  listeners.forEach(listener => listener());
}

/** Borra de la memoria los datos de la empresa al terminar la sesión. */
export function clearCloudData() {
  if (!CLOUD_MODE) return;
  data = synced = emptyData();
  cloudVersion = 0;
  cloudTenant = null;
  listeners.forEach(listener => listener());
}

/** Espera los guardados en curso (antes de cerrar sesión). */
export const flushCloudData = () => cloudWriteQueue;

/** Trae lo que guardaron otras personas. No hace nada si hay cambios propios sin guardar. */
export function refreshCloudData() {
  if (!CLOUD_MODE) return;
  cloudWriteQueue = cloudWriteQueue.then(async () => {
    if (data !== synced || !cloudTenant) return;
    const latest = await apiRequest<CloudSnapshot>('/api/app-data');
    if (data === synced && latest.version !== cloudVersion) hydrateCloudData(latest);
  }).catch(() => { /* Sin conexión se conserva lo que ya está en pantalla; se reintenta luego. */ });
}

/**
 * Guarda en la nube. Si otra persona guardó antes, aplica los cambios propios sobre
 * los datos más recientes y reintenta, para que nadie pierda su trabajo.
 */
async function saveToCloud() {
  const tenantId = cloudTenant;
  if (!tenantId) return;
  for (let attempt = 1; data !== synced && cloudTenant === tenantId; attempt += 1) {
    const sent = data;
    try {
      const saved = await apiRequest<{ version: number }>('/api/app-data', { method: 'PUT', tenantId, body: { version: cloudVersion, data: sent } });
      if (cloudTenant !== tenantId) return;
      cloudVersion = saved.version;
      synced = sent;
      return;
    } catch (caught) {
      if (!(caught instanceof ApiError)) throw caught;
      if (caught.status === 403) {
        // El rol no permite guardar: se descarta el cambio para no mostrar algo que no existe.
        data = synced;
        listeners.forEach(listener => listener());
      }
      if (caught.status !== 409 || attempt >= MAX_SAVE_ATTEMPTS) throw caught;
      const latest = await apiRequest<CloudSnapshot>('/api/app-data', { tenantId });
      if (cloudTenant !== tenantId) return;
      const merged = mergeChanges(synced, data, latest.data);
      hydrateCloudData(latest);
      data = withCurrentStatuses(merged);
      listeners.forEach(listener => listener());
    }
  }
}

function commit(next: AppData) {
  if (!canWrite) { notify('Tu rol no permite guardar cambios.', 'bad'); return; }
  data = withCurrentStatuses(next);
  if (CLOUD_MODE) {
    cloudWriteQueue = cloudWriteQueue.then(saveToCloud).catch(caught => {
      notify(caught instanceof ApiError && [400, 401, 403, 413].includes(caught.status) ? caught.message : 'No se pudo guardar en la nube. Revisa tu conexión y vuelve a intentar.', 'bad');
    });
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
  const entry: CustomerActivity = { id: newId('act'), customerId, type, text, date: nowIso(), user: currentUserName };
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
/** Alta de varios clientes a la vez; asigna los códigos a continuación del último. */
export function importCustomers(customers: Omit<Customer, 'id' | 'code'>[]) {
  const first = Number(nextCustomerCode().replace(/\D/g, ''));
  const added = customers.map((customer, index): Customer => ({ ...customer, id: newId('c'), code: customerCode(first + index) }));
  commit({ ...data, customers: [...added, ...data.customers] });
}

export const saveNetworkDevice = (device: NetworkDevice) => commit({ ...data, networkDevices: upsert(data.networkDevices, device) });
export const deleteNetworkDevice = (deviceId: string) => commit({ ...data, networkDevices: data.networkDevices.filter(device => device.id !== deviceId) });

export const saveInvoice = (invoice: Invoice) => commit({ ...data, invoices: upsert(data.invoices, invoice) });

/** Guarda las mensualidades y mueve la fecha límite de pago de esos clientes. */
export function addMonthlyInvoices(invoices: Invoice[], dueDate: string) {
  const billed = new Set(invoices.map(invoice => invoice.customerId));
  commit({
    ...data,
    invoices: [...invoices, ...data.invoices],
    customers: data.customers.map(customer => billed.has(customer.id) ? { ...customer, nextCutDate: dueDate } : customer),
  });
}

/** Anula una factura sin pagos. Con pagos no se elimina, para no perder el dinero registrado. */
export function deleteInvoice(invoiceId: string) {
  if (data.payments.some(payment => payment.invoiceId === invoiceId)) return false;
  commit({ ...data, invoices: data.invoices.filter(invoice => invoice.id !== invoiceId) });
  return true;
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

/** Restaura los datos de ejemplo. Solo en modo local: en la nube reemplazaría los datos reales de la empresa. */
export function resetDemoData() {
  if (CLOUD_MODE) return;
  commit(copyInitialData());
  fileStorage.clear().catch(() => { /* Si IndexedDB no está disponible no hay archivos que borrar. */ });
}

export function newId(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

const customerCode = (number: number) => `CL-${String(number).padStart(4, '0')}`;

export function nextCustomerCode() {
  const max = data.customers.reduce((highest, customer) => Math.max(highest, Number(customer.code?.replace(/\D/g, '')) || 0), 0);
  return customerCode(max + 1);
}

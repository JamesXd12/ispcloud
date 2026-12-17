/** Contratos entre la API (`apps/api`) y el panel (`apps/web`). Los montos viajan en dólares; las fechas, como YYYY-MM-DD. */

export interface HealthResponse {
  status: 'ok';
  service: 'isp-cloud-api';
  database: 'connected';
}

export interface ApiErrorResponse {
  error: { code: string; message: string };
}

export type CustomerStatus = 'activo' | 'cortado';
export type InvoiceStatus = 'pagada' | 'pendiente' | 'vencida';
/** `tarjeta` solo aparece en pagos anteriores a la Beta; los nuevos son efectivo o transferencia. */
export type PaymentMethod = 'efectivo' | 'transferencia' | 'tarjeta';
export type TaskKind = 'instalacion' | 'soporte' | 'otra';
export type TaskStatus = 'pendiente' | 'en_proceso' | 'completada';

export interface PlanInput { name: string; downMbps: number; upMbps: number; price: number }
export interface Plan extends PlanInput { id: string; /** Clientes que lo tienen asignado. */ customers: number }

export interface CustomerInput {
  name: string;
  phone: string;
  address: string | null;
  reference: string | null;
  lat: number | null;
  lng: number | null;
  planId: string | null;
  /** Día del mes en que vence su mensualidad (1–31; en meses cortos, el último día). */
  cutDay: number;
  status: CustomerStatus;
  notes: string | null;
}

export interface Customer extends CustomerInput {
  id: string;
  code: string;
  planName: string | null;
  price: number | null;
  /** Desde cuándo está cortado. */
  cutAt: string | null;
  /** Todo lo que debe, vencido o no. */
  balance: number;
  overdue: number;
  overdueSince: string | null;
}

export interface Invoice {
  id: string;
  customerId: string;
  customerName: string;
  period: string;
  /** Motivo de un cobro aparte; `null` es la mensualidad. */
  concept: string | null;
  amount: number;
  balance: number;
  dueDate: string;
  status: InvoiceStatus;
}

export interface Payment {
  id: string;
  customerId: string;
  customerName: string;
  invoiceId: string;
  period: string;
  concept: string | null;
  amount: number;
  method: PaymentMethod;
  date: string;
  user: string | null;
}

/** El pago se aplica a las facturas más antiguas primero. `id` evita registrarlo dos veces si se reintenta. */
export interface PaymentInput { id: string; customerId: string; amount: number; method: PaymentMethod; date: string }
export interface PaymentResult { amount: number; balance: number; customerStatus: CustomerStatus }

export interface MonthlyPreview { period: string; count: number; total: number; alreadyBilled: number; withoutPlan: number }

export interface TaskInput {
  title: string;
  kind: TaskKind;
  description: string | null;
  customerId: string | null;
  dueDate: string;
  assignee: string | null;
  status: TaskStatus;
}
export interface Task extends TaskInput { id: string; customerName: string | null; customerPhone: string | null; completedAt: string | null }

export interface CustomerDetail { customer: Customer; invoices: Invoice[]; payments: Payment[]; tasks: Task[] }

export interface Dashboard {
  activeCustomers: number;
  cutCustomers: number;
  collectedToday: number;
  collectedMonth: number;
  overdueInvoices: number;
  overdueTotal: number;
  openTasks: number;
  /** Los que más tiempo llevan debiendo. */
  debtors: Customer[];
  nextTasks: Task[];
  hasPlans: boolean;
  hasInvoices: boolean;
}

export interface CompanyInfo { name: string; phone: string | null; address: string | null; taxId: string | null }

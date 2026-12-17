import { apiRequest } from '@/api/client';
import type {
  CompanyInfo, Customer, CustomerDetail, CustomerInput, Dashboard, Invoice, MonthlyPreview, Payment, PaymentInput, PaymentResult, Plan, PlanInput, Task, TaskInput,
} from '@/types';

/** Negocio del ISP. La empresa la decide la sesión en el servidor: aquí nunca se elige. */
const get = <T>(path: string, query?: Record<string, string | undefined>) => apiRequest<T>(path, { query });
const send = <T>(method: string, path: string, body?: unknown) => apiRequest<T>(path, { method, body });

export const dashboardApi = { get: () => get<Dashboard>('/api/dashboard') };

export const companyApi = {
  get: () => get<CompanyInfo>('/api/company'),
  update: (input: CompanyInfo) => send<CompanyInfo>('PUT', '/api/company', input),
};

export const plansApi = {
  list: () => get<Plan[]>('/api/plans'),
  create: (input: PlanInput) => send<Plan>('POST', '/api/plans', input),
  update: (id: string, input: PlanInput) => send<Plan>('PUT', `/api/plans/${id}`, input),
  remove: (id: string) => send<void>('DELETE', `/api/plans/${id}`),
};

export const customersApi = {
  list: () => get<Customer[]>('/api/customers'),
  get: (id: string) => get<CustomerDetail>(`/api/customers/${id}`),
  create: (input: CustomerInput) => send<Customer>('POST', '/api/customers', input),
  /** Solo cambia los campos enviados. */
  update: (id: string, input: Partial<CustomerInput>) => send<Customer>('PATCH', `/api/customers/${id}`, input),
  remove: (id: string) => send<void>('DELETE', `/api/customers/${id}`),
  import: (customers: CustomerInput[]) => send<{ created: number }>('POST', '/api/customers/import', { customers }),
};

export const invoicesApi = {
  list: (period: string) => get<Invoice[]>('/api/invoices', { period }),
  previewMonthly: (period: string) => get<MonthlyPreview>('/api/invoices/monthly', { period }),
  generateMonthly: (period: string) => send<MonthlyPreview>('POST', '/api/invoices/monthly', { period }),
  /** Cobro aparte de la mensualidad. */
  create: (input: { customerId: string; concept: string; amount: number; dueDate: string }) => send<Invoice>('POST', '/api/invoices', input),
  remove: (id: string) => send<void>('DELETE', `/api/invoices/${id}`),
};

export const paymentsApi = {
  list: (month: string) => get<Payment[]>('/api/payments', { month }),
  create: (input: PaymentInput) => send<PaymentResult>('POST', '/api/payments', input),
  remove: (id: string) => send<void>('DELETE', `/api/payments/${id}`),
};

export const tasksApi = {
  list: (status: 'abiertas' | 'completada') => get<Task[]>('/api/tasks', { status }),
  create: (input: TaskInput) => send<Task>('POST', '/api/tasks', input),
  update: (id: string, input: Partial<TaskInput>) => send<Task>('PATCH', `/api/tasks/${id}`, input),
  remove: (id: string) => send<void>('DELETE', `/api/tasks/${id}`),
};

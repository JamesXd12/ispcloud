/** Los registros del negocio comparten contrato con la API; aquí se añaden los de sesión y usuarios. */
export type {
  CompanyInfo, Customer, CustomerDetail, CustomerInput, CustomerStatus, Dashboard, Invoice, InvoiceStatus, MonthlyPreview,
  Payment, PaymentInput, PaymentMethod, PaymentResult, Plan, PlanInput, Task, TaskInput, TaskKind, TaskStatus,
} from '@isp-cloud/shared-types';

/** De menor a mayor permiso; cada rol puede todo lo del anterior. */
export type Role = 'lectura' | 'operador' | 'admin';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  active: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  /** Solo en el usuario de la sesión. */
  company?: { id: string; name: string };
  /** Puede crear y suspender empresas; no ve los datos de las demás. */
  platformAdmin?: boolean;
  /** Entró con una contraseña temporal: debe cambiarla antes de usar el panel. */
  mustChangePassword?: boolean;
}

/** Acción del administrador de la plataforma sobre una empresa. */
export interface CompanyEvent {
  id: string;
  action: 'created' | 'suspended' | 'reactivated' | 'password_reset';
  actorName: string;
  detail: string | null;
  createdAt: string;
}

/** Empresa que usa la plataforma, sin sus registros. */
export interface Company {
  id: string;
  name: string;
  active: boolean;
  users: number;
  /** Correo de su administrador principal. */
  adminEmail: string | null;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface UserInput { name: string; email: string; role: Role; active?: boolean; password?: string }

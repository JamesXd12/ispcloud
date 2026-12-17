/** Textos, tonos e iconos de cada estado. Un único lugar para que todo el panel hable igual. */
import type { IconName } from '@/components/Icon';
import type { CustomerStatus, InvoiceStatus, PaymentMethod, Role, TaskKind, TaskStatus } from '@/types';

export type Tone = 'ok' | 'warn' | 'bad' | 'info' | 'neutral';

export const customerStatus: Record<CustomerStatus, { label: string; tone: Tone }> = {
  activo: { label: 'Activo', tone: 'ok' },
  cortado: { label: 'Cortado', tone: 'bad' },
};

export const invoiceStatus: Record<InvoiceStatus, { label: string; tone: Tone }> = {
  pagada: { label: 'Pagada', tone: 'ok' },
  pendiente: { label: 'Pendiente', tone: 'warn' },
  vencida: { label: 'Vencida', tone: 'bad' },
};

export const paymentMethod: Record<PaymentMethod, string> = { efectivo: 'Efectivo', transferencia: 'Transferencia', tarjeta: 'Tarjeta' };

export const taskKind: Record<TaskKind, { label: string; icon: IconName }> = {
  instalacion: { label: 'Instalación', icon: 'plug' },
  soporte: { label: 'Soporte', icon: 'wrench' },
  otra: { label: 'Otra', icon: 'list' },
};

/** `next` y `action`: el paso siguiente del flujo y el texto del botón que lo da. */
export const taskStatus: Record<TaskStatus, { label: string; tone: Tone; next: TaskStatus; action: string; icon: IconName }> = {
  pendiente: { label: 'Pendiente', tone: 'warn', next: 'en_proceso', action: 'Iniciar', icon: 'play' },
  en_proceso: { label: 'En proceso', tone: 'info', next: 'completada', action: 'Completar', icon: 'check' },
  completada: { label: 'Completada', tone: 'ok', next: 'pendiente', action: 'Reabrir', icon: 'refresh' },
};

export const role: Record<Role, { label: string; tone: Tone; description: string }> = {
  admin: { label: 'Administrador', tone: 'info', description: 'Todo, incluidos los planes, los usuarios y los datos de la empresa.' },
  operador: { label: 'Operador', tone: 'ok', description: 'Ve todo y registra clientes, facturas, pagos y tareas.' },
  lectura: { label: 'Lectura', tone: 'neutral', description: 'Solo ve: no puede cambiar nada.' },
};

/**
 * Flujo de suspensión/reconexión: primero se pide a la red y solo si responde
 * bien se registra el cambio. Sin backend de red, `network` responde con
 * `applied: false` y el cambio queda solo como registro administrativo.
 */
import { network } from '@/integrations';
import { getAppData, newId, recordCutEvent } from '@/lib/repository';
import { nowIsoMinutes } from '@/lib/format';
import type { CutEventType } from '@/types';

export const CURRENT_USER = 'Administrador';

export const suspensionReasons = ['Falta de pago', 'Solicitud del cliente', 'Mantenimiento de red', 'Otro'];
export const reconnectionReasons = ['Pago registrado', 'Promesa de pago', 'Solicitud del cliente', 'Otro'];

export async function changeServiceState(customerId: string, type: CutEventType, reason: string, note?: string) {
  const data = getAppData();
  const customer = data.customers.find(item => item.id === customerId);
  if (!customer) return { ok: false, applied: false, message: 'Cliente no encontrado.' };
  const services = data.services.filter(service => service.customerId === customerId);
  const result = type === 'suspension'
    ? await network.suspendCustomer(customer, services)
    : await network.reconnectCustomer(customer, services);
  if (result.ok) {
    recordCutEvent({ id: newId('k'), customerId, type, reason, note: note?.trim() || undefined, date: nowIsoMinutes(), user: CURRENT_USER, source: 'manual' });
  }
  return result;
}

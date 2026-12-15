/**
 * Gateway usado mientras no exista el backend de red. No inventa datos:
 * el estado siempre es "desconocido" y las suspensiones/reconexiones solo
 * se registran en ISP Cloud, avisando que deben aplicarse en el equipo.
 */
import type { NetworkGateway } from '@/integrations/types';

export const disconnectedGateway: NetworkGateway = {
  mode: 'sin_conexion',

  async getConnectionStatus() {
    return { state: 'desconocido', checkedAt: '', source: 'sin_integracion' };
  },

  async suspendCustomer(customer) {
    return { ok: true, applied: false, message: `Suspensión de ${customer.name} registrada. Aplícala en el MikroTik/OLT: la red aún no está conectada.` };
  },

  async reconnectCustomer(customer) {
    return { ok: true, applied: false, message: `Reconexión de ${customer.name} registrada. Aplícala en el MikroTik/OLT: la red aún no está conectada.` };
  },
};

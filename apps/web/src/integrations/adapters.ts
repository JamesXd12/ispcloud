/**
 * Puntos de extensión para integraciones reales. NO están implementados:
 * se dejan como plantilla para conectar MikroTik y OLTs sin tocar la interfaz.
 *
 * Por seguridad, estas llamadas deben ir a un backend propio (nunca directo
 * desde el navegador con credenciales del router u OLT).
 */
import type { NetworkDevice } from '@/types';
import type { OltAdapter, RouterAdapter } from '@/integrations/types';

const notImplemented = (what: string) => Promise.reject(new Error(`${what}: integración pendiente de implementar en el backend.`));

/** MikroTik RouterOS: deshabilitar/habilitar PPPoE secret o mover IP a una address-list de morosos. */
export function createMikrotikAdapter(device: NetworkDevice): RouterAdapter {
  return {
    vendor: `MikroTik (${device.host})`,
    getClientStatus: () => notImplemented('Estado PPPoE'),
    disableClient: () => notImplemented('Suspensión en MikroTik'),
    enableClient: () => notImplemented('Reconexión en MikroTik'),
  };
}

/** OLT GPON: estado de ONU y potencia RX por puerto PON. Cada fabricante tendrá su propia implementación. */
export function createOltAdapter(device: NetworkDevice): OltAdapter {
  return {
    vendor: `${device.vendor} (${device.host})`,
    getOnuStatus: () => notImplemented(`Estado de ONU en OLT ${device.vendor}`),
  };
}

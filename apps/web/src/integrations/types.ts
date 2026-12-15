/**
 * Contratos de integración con la red. Las páginas solo conocen `NetworkGateway`;
 * cada fabricante (MikroTik, OLT Huawei/ZTE/VSOL, sistemas externos) se conecta
 * en el backend implementando un adaptador. El navegador nunca habla con los equipos.
 */
import type { Customer, Service } from '@/types';

export type LinkState = 'online' | 'offline' | 'desconocido';
/** `sin_conexion`: no hay backend de red; ningún dato de estado es real. */
export type IntegrationMode = 'sin_conexion' | 'api';

export interface ConnectionStatus {
  state: LinkState;
  /** Potencia óptica recibida en dBm (solo fibra). Rango sano típico: -8 a -25 dBm. */
  rxPower?: number;
  uptime?: string;
  checkedAt: string;
  /** De dónde salió el dato, para mostrarlo con honestidad en la interfaz. */
  source: 'sin_integracion' | 'router' | 'olt';
}

/**
 * Resultado de una acción de red. `applied` indica si el cambio se ejecutó
 * realmente en un equipo; con `ok` y sin `applied` solo se registra en ISP Cloud.
 */
export interface ActionResult { ok: boolean; applied: boolean; message: string }

/** Fachada única que usa la interfaz. */
export interface NetworkGateway {
  readonly mode: IntegrationMode;
  getConnectionStatus(service: Service): Promise<ConnectionStatus>;
  suspendCustomer(customer: Customer, services: Service[]): Promise<ActionResult>;
  reconnectCustomer(customer: Customer, services: Service[]): Promise<ActionResult>;
}

/** Router de borde que autentica clientes (p. ej. MikroTik vía API REST de RouterOS 7). */
export interface RouterAdapter {
  readonly vendor: string;
  getClientStatus(service: Service): Promise<Pick<ConnectionStatus, 'state' | 'uptime'>>;
  disableClient(service: Service): Promise<ActionResult>;
  enableClient(service: Service): Promise<ActionResult>;
}

/** OLT que administra ONUs (Huawei, ZTE, VSOL…). */
export interface OltAdapter {
  readonly vendor: string;
  getOnuStatus(service: Service): Promise<Pick<ConnectionStatus, 'state' | 'rxPower'>>;
}

/** Sistema de administración externo para sincronizar clientes o pagos. */
export interface ExternalSystemAdapter {
  readonly name: string;
  pullCustomers(): Promise<Customer[]>;
}

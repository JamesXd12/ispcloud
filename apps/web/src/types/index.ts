/** Estado comercial del servicio. "pendiente" = contratado pero aún sin instalar/activar. */
export type CustomerStatus = 'activo' | 'suspendido' | 'pendiente';
export type InvoiceStatus = 'pagada' | 'pendiente' | 'vencida';
export type PaymentMethod = 'Efectivo' | 'Transferencia' | 'Tarjeta';
export type ServiceType = 'Fibra GPON' | 'Radio' | 'IPTV';
export type TaskCategory = 'instalacion' | 'mantenimiento' | 'soporte' | 'corte' | 'reconexion' | 'otra';
export type TaskStatus = 'pendiente' | 'en_progreso' | 'completada';
export type TaskPriority = 'baja' | 'media' | 'alta';
export type CutEventType = 'suspension' | 'reconexion';
/** Categorías de movimientos manuales. Las de ingreso son `instalacion`, `venta` y `otro_ingreso`. */
export type ExpenseCategory = 'infraestructura' | 'equipos' | 'transporte' | 'personal' | 'servicios' | 'otros' | 'instalacion' | 'venta' | 'otro_ingreso';
export type MovementKind = 'ingreso' | 'egreso';

export interface Plan { id: string; name: string; downMbps: number; upMbps: number; price: number }

export interface Customer {
  id: string;
  /** Código corto visible para el operador, p. ej. CL-0012. */
  code: string;
  name: string;
  phone: string;
  email?: string;
  city: string;
  planId: string;
  status: CustomerStatus;
  identification?: string;
  address?: string;
  tags?: string[];
  /** Día del mes en que vence el pago antes de cortar. */
  nextCutDate?: string;
  /** Barrio, sector o zona (útil para agrupar rutas). */
  sector?: string;
  /** Referencia para llegar al domicilio. */
  reference?: string;
  /** Coordenadas WGS84 en grados decimales. */
  lat?: number;
  lng?: number;
}

export type NoteCategory = 'general' | 'administrativa' | 'tecnica' | 'instalacion' | 'interna';

/** Descripción u observación del expediente de un cliente. */
export interface CustomerNote {
  id: string;
  customerId: string;
  category: NoteCategory;
  text: string;
  createdAt: string;
  updatedAt?: string;
  author: string;
}

export type AttachmentKind = 'foto' | 'documento';

/**
 * Metadatos de un archivo del expediente. El contenido binario vive aparte
 * (`lib/fileStorage`), identificado por `storageKey`, para poder moverlo a un servidor.
 */
export interface CustomerAttachment {
  id: string;
  customerId: string;
  kind: AttachmentKind;
  name: string;
  mimeType: string;
  size: number;
  description?: string;
  createdAt: string;
  storageKey: string;
}

export type ActivityType = 'perfil' | 'nota' | 'foto' | 'documento' | 'ubicacion';

/** Cambio registrado en el expediente (alimenta el historial del cliente). */
export interface CustomerActivity {
  id: string;
  customerId: string;
  type: ActivityType;
  date: string;
  text: string;
  user: string;
}

export interface Service {
  id: string;
  customerId: string;
  type: ServiceType;
  ip: string;
  onu: string;
  installedAt: string;
  serial?: string;
  mac?: string;
  /** Usuario PPPoE o identificador en el router (futuro: MikroTik). */
  pppoeUser?: string;
  /** Equipo de red que entrega el servicio (ver NetworkDevice). */
  deviceId?: string;
  /** Puerto PON / sector de radio, p. ej. "0/1/3". */
  port?: string;
  routerModel?: string;
}

export interface Invoice { id: string; customerId: string; period: string; amount: number; status: InvoiceStatus; dueDate?: string;
  /** Motivo de una factura suelta (instalación, equipo…). Sin concepto es la mensualidad. */
  concept?: string }
export interface Payment { id: string; invoiceId: string; customerId: string; method: PaymentMethod; amount: number; date: string;
  /** Quién registró el pago. */
  user?: string }

/**
 * Movimiento de dinero registrado a mano (fuera de los pagos de facturas).
 * Sin `kind` se trata como egreso, para conservar los datos guardados antes de existir "otros ingresos".
 */
export interface FinancialExpense {
  id: string;
  kind?: MovementKind;
  date: string;
  category: ExpenseCategory;
  description: string;
  amount: number;
  method: PaymentMethod;
  reference?: string;
  responsible?: string;
}

export interface CashClosure {
  id: string;
  date: string;
  openingCash: number;
  countedCash: number;
  note?: string;
}

export interface Task {
  id: string;
  title: string;
  description: string;
  category: TaskCategory;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: string;
  dueTime?: string;
  customerId?: string;
  assignee?: string;
}

/** Registro de una suspensión o reconexión. `source` distingue acciones manuales de futuras automáticas. */
export interface CutEvent {
  id: string;
  customerId: string;
  type: CutEventType;
  date: string;
  reason: string;
  note?: string;
  user: string;
  source: 'manual' | 'automatico';
}

/** Tipo de dispositivo del inventario de red (backend: `app/modules/devices`). */
export type DeviceKind = 'olt' | 'onu' | 'mikrotik' | 'router' | 'switch' | 'server' | 'other';
/** Estado administrativo decidido por el operador; no es el estado de red medido. */
export type DeviceStatus = 'activo' | 'mantenimiento' | 'inactivo';

/** Campos editables de un dispositivo. Los opcionales vacíos viajan como `null`. */
export interface DeviceInput {
  kind: DeviceKind;
  name: string;
  brand: string | null;
  model: string | null;
  ipAddress: string | null;
  macAddress: string | null;
  serialNumber: string | null;
  location: string | null;
  latitude: number | null;
  longitude: number | null;
  description: string | null;
  status: DeviceStatus;
  /** El motor de monitoreo solo vigilará equipos con esta marca y con IP. */
  monitoringEnabled: boolean;
  /** Equipo del que depende (p. ej. ONU → OLT). */
  parentId: string | null;
}

/** Dispositivo guardado en el backend. */
export interface Device extends DeviceInput {
  id: string;
  createdAt: string;
  updatedAt: string;
}

/** Estado de red medido por el motor de monitoreo. `unknown`: aún sin mediciones suficientes. */
export type LinkState = 'online' | 'degraded' | 'offline' | 'unknown';

export interface MonitorStatus {
  running: boolean;
  lastCycleAt: string | null;
  startedAt: string | null;
  intervalSeconds: number | null;
  devicesChecked: number;
  cycleDurationMs: number | null;
  probeMethod: string | null;
  lastError: string | null;
}

export interface LinkStateInfo {
  state: LinkState;
  since: string | null;
  upSince: string | null;
  lastCheckAt: string | null;
  latencyMs: number | null;
  lossPct: number | null;
}

export interface DeviceStateSummary extends LinkStateInfo { deviceId: string }

export type EventType = 'device_down' | 'device_up' | 'high_latency' | 'packet_loss' | 'performance_recovered' | 'device_registered' | 'monitor_error' | 'integration_error';
export type EventSeverity = 'critical' | 'warning' | 'info' | 'ok';

export interface NetworkEvent {
  id: number;
  type: EventType;
  severity: EventSeverity;
  deviceId: string | null;
  deviceName: string | null;
  message: string;
  details: Record<string, unknown> | null;
  createdAt: string;
}

export interface MonitoringAlert extends LinkStateInfo {
  deviceId: string;
  name: string;
  kind: DeviceKind;
  ipAddress: string | null;
  location: string | null;
  maintenance: boolean;
}

export interface MonitoringOverview {
  overall: 'ok' | 'warning' | 'critical' | 'unknown';
  monitored: number;
  online: number;
  degraded: number;
  offline: number;
  unknown: number;
  availability24h: number | null;
  avgLatencyMs: number | null;
  avgLossPct: number | null;
  alerts: MonitoringAlert[];
  recentEvents: NetworkEvent[];
}

export interface LatencyPoint { at: string; latencyMs: number | null; lossPct: number; down: boolean }

export interface Incident { id: number; startedAt: string; endedAt: string | null; resolution: string | null; durationSeconds: number }

export interface DeviceMonitoring extends LinkStateInfo {
  deviceId: string;
  monitored: boolean;
  lastRttMinMs: number | null;
  lastRttMaxMs: number | null;
  lastError: string | null;
  availability24h: number | null;
  availability7d: number | null;
  latencyWarnMs: number;
  lossWarnPct: number;
  series: LatencyPoint[];
  incidents: Incident[];
}

/* ── Notificaciones por WhatsApp ──
 * Los secretos (token, app secret, verify token) solo se envían al guardar; la API devuelve
 * únicamente si existen y sus últimos 4 caracteres. */
export type WhatsAppConnectionStatus = 'unchecked' | 'ok' | 'error';

export interface WhatsAppConfig {
  enabled: boolean;
  phoneNumberId: string | null;
  wabaId: string | null;
  appId: string | null;
  apiVersion: string;
  hasAccessToken: boolean;
  accessTokenHint: string | null;
  hasAppSecret: boolean;
  hasVerifyToken: boolean;
  verifyTokenHint: string | null;
  webhookPath: string;
  webhookUrl: string | null;
  cooldownMinutes: number;
  notifyMaintenance: boolean;
  status: WhatsAppConnectionStatus;
  statusMessage: string | null;
  checkedAt: string | null;
  displayPhoneNumber: string | null;
  verifiedName: string | null;
  secretKeySource: 'env' | 'file';
}

export interface WhatsAppConfigInput {
  enabled: boolean;
  phoneNumberId: string | null;
  wabaId: string | null;
  appId: string | null;
  /** `null` = conservar el valor guardado. */
  accessToken: string | null;
  appSecret: string | null;
  verifyToken: string | null;
  cooldownMinutes: number;
  notifyMaintenance: boolean;
}

export interface NotificationRecipient { id: string; name: string; phone: string; enabled: boolean; eventTypes: EventType[]; createdAt: string }
export interface NotificationRecipientInput { name: string; phone: string; enabled: boolean; eventTypes: EventType[] }

export interface NotificationRule {
  eventType: EventType;
  configured: boolean;
  enabled: boolean;
  templateName: string | null;
  language: string | null;
  variables: string[];
  deviceKinds: DeviceKind[];
  suggestedVariables: string[];
  updatedAt: string | null;
}
export interface NotificationRuleInput { enabled: boolean; templateName: string; language: string; variables: string[]; deviceKinds: DeviceKind[] }

export interface TemplateVariable { name: string; label: string }
export interface MetaTemplate { name: string; language: string; status: string; category: string | null; body: string | null; parameterCount: number }

export type MessageStatus = 'pending' | 'sent' | 'delivered' | 'read' | 'failed' | 'skipped';
export interface NotificationMessage {
  id: number;
  eventId: number | null;
  eventType: EventType | null;
  deviceId: string | null;
  recipientName: string;
  phone: string;
  templateName: string;
  language: string;
  parameters: string[];
  status: MessageStatus;
  attempts: number;
  nextAttemptAt: string | null;
  error: string | null;
  createdAt: string;
  sentAt: string | null;
  updatedAt: string;
}

export interface NotifierStatus { running: boolean; lastRunAt: string | null; lastError: string | null; pending: number; sent24h: number; failed24h: number; skipped24h: number }

/* ---------- Usuarios y sesión (backend: /api/auth, /api/users, /api/audit) ---------- */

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
  /** Solo en el usuario de la sesión, en la versión de Cloudflare. */
  company?: { id: string; name: string };
  /** Puede crear y suspender empresas; no ve los datos de las demás. */
  platformAdmin?: boolean;
}

/** Empresa que usa la plataforma, sin sus registros. */
export interface Company {
  id: string;
  name: string;
  active: boolean;
  users: number;
  ownerEmail: string | null;
  storageBytes: number;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface UserInput { name: string; email: string; role: Role; active?: boolean; password?: string }

export interface AuditEntry {
  id: number;
  userId: string | null;
  userName: string | null;
  /** "entidad.verbo": auth.login, device.create… */
  action: string;
  entityId: string | null;
  summary: string;
  details: Record<string, unknown> | null;
  ip: string | null;
  createdAt: string;
}

/**
 * Equipo de red de la demo administrativa (datos locales de ejemplo), usado por las
 * conexiones de clientes. El inventario real de dispositivos es `Device` (backend).
 */
export type NetworkDeviceKind = 'router' | 'olt';
export interface NetworkDevice {
  id: string;
  name: string;
  kind: NetworkDeviceKind;
  vendor: 'MikroTik' | 'Huawei' | 'ZTE' | 'VSOL' | 'Otro';
  host: string;
  location: string;
}

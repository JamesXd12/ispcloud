/** Textos, tonos e iconos de cada estado. Un único lugar para que todo el panel hable igual. */
import type { IconName } from '@/components/Icon';
import type { ActivityType, CustomerStatus, DeviceKind, DeviceStatus, EventSeverity, EventType, LinkState, MessageStatus, Role, WhatsAppConnectionStatus, ExpenseCategory, InvoiceStatus, MovementKind, NoteCategory, TaskCategory, TaskPriority, TaskStatus } from '@/types';

export type Tone = 'ok' | 'warn' | 'bad' | 'info' | 'neutral';

export const customerStatus: Record<CustomerStatus, { label: string; tone: Tone }> = {
  activo: { label: 'Activo', tone: 'ok' },
  suspendido: { label: 'Suspendido', tone: 'bad' },
  pendiente: { label: 'Pendiente', tone: 'info' },
};

export const invoiceStatus: Record<InvoiceStatus, { label: string; tone: Tone }> = {
  pagada: { label: 'Pagada', tone: 'ok' },
  pendiente: { label: 'Pendiente', tone: 'warn' },
  vencida: { label: 'Vencida', tone: 'bad' },
};

export const expenseCategory: Record<ExpenseCategory, { label: string; tone: Tone; kind: MovementKind }> = {
  infraestructura: { label: 'Infraestructura', tone: 'info', kind: 'egreso' },
  equipos: { label: 'Equipos y materiales', tone: 'neutral', kind: 'egreso' },
  transporte: { label: 'Transporte', tone: 'warn', kind: 'egreso' },
  personal: { label: 'Personal', tone: 'neutral', kind: 'egreso' },
  servicios: { label: 'Servicios básicos', tone: 'info', kind: 'egreso' },
  otros: { label: 'Otros gastos', tone: 'neutral', kind: 'egreso' },
  instalacion: { label: 'Cobro de instalación', tone: 'ok', kind: 'ingreso' },
  venta: { label: 'Venta de equipos', tone: 'ok', kind: 'ingreso' },
  otro_ingreso: { label: 'Otro ingreso', tone: 'ok', kind: 'ingreso' },
};

/** Tipo de un movimiento manual; los registros viejos sin `kind` son egresos. */
export const movementKind = (item: { kind?: MovementKind }): MovementKind => item.kind ?? 'egreso';

export const taskCategory: Record<TaskCategory, { label: string; icon: IconName }> = {
  instalacion: { label: 'Instalación', icon: 'cable' },
  mantenimiento: { label: 'Mantenimiento', icon: 'wrench' },
  soporte: { label: 'Soporte técnico', icon: 'headset' },
  corte: { label: 'Corte', icon: 'power' },
  reconexion: { label: 'Reconexión', icon: 'plug' },
  otra: { label: 'Otra', icon: 'dots' },
};

export const taskStatus: Record<TaskStatus, { label: string; tone: Tone }> = {
  pendiente: { label: 'Pendiente', tone: 'neutral' },
  en_progreso: { label: 'En proceso', tone: 'info' },
  completada: { label: 'Completada', tone: 'ok' },
};

export const noteCategory: Record<NoteCategory, { label: string; tone: Tone; icon: IconName }> = {
  general: { label: 'Descripción general', tone: 'neutral', icon: 'user' },
  administrativa: { label: 'Administrativa', tone: 'info', icon: 'wallet' },
  tecnica: { label: 'Nota técnica', tone: 'warn', icon: 'wrench' },
  instalacion: { label: 'Instalación', tone: 'ok', icon: 'cable' },
  interna: { label: 'Comentario interno', tone: 'bad', icon: 'message' },
};

export const activityType: Record<ActivityType, { label: string; icon: IconName }> = {
  perfil: { label: 'Perfil', icon: 'user' },
  nota: { label: 'Nota', icon: 'note' },
  foto: { label: 'Fotografía', icon: 'image' },
  documento: { label: 'Documento', icon: 'file' },
  ubicacion: { label: 'Ubicación', icon: 'mapPin' },
};

export const deviceKind: Record<DeviceKind, { label: string; icon: IconName }> = {
  olt: { label: 'OLT', icon: 'layers' },
  onu: { label: 'ONU / ONT', icon: 'cable' },
  mikrotik: { label: 'MikroTik', icon: 'router' },
  router: { label: 'Router', icon: 'router' },
  switch: { label: 'Switch', icon: 'columns' },
  server: { label: 'Servidor', icon: 'server' },
  other: { label: 'Otro', icon: 'dots' },
};

export const deviceStatus: Record<DeviceStatus, { label: string; tone: Tone }> = {
  activo: { label: 'Activo', tone: 'ok' },
  mantenimiento: { label: 'En mantenimiento', tone: 'warn' },
  inactivo: { label: 'Inactivo', tone: 'neutral' },
};

/** Estado de red medido. Siempre se muestra con texto e icono, no solo color. */
export const linkState: Record<LinkState, { label: string; tone: Tone; icon: IconName }> = {
  online: { label: 'En línea', tone: 'ok', icon: 'wifi' },
  degraded: { label: 'Degradado', tone: 'warn', icon: 'alert' },
  offline: { label: 'Fuera de línea', tone: 'bad', icon: 'wifiOff' },
  unknown: { label: 'Sin datos aún', tone: 'neutral', icon: 'clock' },
};

export const eventType: Record<EventType, { label: string; icon: IconName }> = {
  device_down: { label: 'Equipo fuera de línea', icon: 'wifiOff' },
  device_up: { label: 'Conexión recuperada', icon: 'wifi' },
  high_latency: { label: 'Latencia elevada', icon: 'clock' },
  packet_loss: { label: 'Pérdida de paquetes', icon: 'alert' },
  performance_recovered: { label: 'Rendimiento normal', icon: 'check' },
  device_registered: { label: 'Nuevo dispositivo', icon: 'plus' },
  monitor_error: { label: 'Error del monitoreo', icon: 'alert' },
  integration_error: { label: 'Falla de integración', icon: 'plug' },
};

/** Grupos de tipos de evento, en el orden en que se muestran al elegir qué notificar. */
export const eventTypeGroups: { label: string; types: EventType[] }[] = [
  { label: 'Infraestructura', types: ['device_down', 'device_up'] },
  { label: 'Rendimiento', types: ['high_latency', 'packet_loss', 'performance_recovered'] },
  { label: 'Sistema', types: ['monitor_error', 'integration_error', 'device_registered'] },
];

/** Tipos de evento que se refieren a un equipo (admiten filtro por tipo de equipo). */
export const deviceEventTypes: EventType[] = ['device_down', 'device_up', 'high_latency', 'packet_loss', 'performance_recovered', 'device_registered'];

export const messageStatus: Record<MessageStatus, { label: string; tone: Tone }> = {
  pending: { label: 'En cola', tone: 'info' },
  sent: { label: 'Enviado', tone: 'ok' },
  delivered: { label: 'Entregado', tone: 'ok' },
  read: { label: 'Leído', tone: 'ok' },
  failed: { label: 'Fallido', tone: 'bad' },
  skipped: { label: 'Omitido', tone: 'neutral' },
};

export const whatsappStatus: Record<WhatsAppConnectionStatus, { label: string; tone: Tone }> = {
  unchecked: { label: 'Sin probar', tone: 'neutral' },
  ok: { label: 'Conectado', tone: 'ok' },
  error: { label: 'Con error', tone: 'bad' },
};

export const eventSeverity: Record<EventSeverity, { label: string; tone: Tone }> = {
  critical: { label: 'Crítico', tone: 'bad' },
  warning: { label: 'Advertencia', tone: 'warn' },
  info: { label: 'Información', tone: 'info' },
  ok: { label: 'Resuelto', tone: 'ok' },
};

export const taskPriority: Record<TaskPriority, { label: string; tone: Tone }> = {
  alta: { label: 'Alta', tone: 'bad' },
  media: { label: 'Media', tone: 'warn' },
  baja: { label: 'Baja', tone: 'neutral' },
};

export const role: Record<Role, { label: string; tone: Tone; description: string }> = {
  admin: { label: 'Administrador', tone: 'info', description: import.meta.env.PROD ? 'Todo, incluidos los usuarios.' : 'Todo, incluidos usuarios, WhatsApp, destinatarios y plantillas.' },
  operador: { label: 'Operador', tone: 'ok', description: import.meta.env.PROD ? 'Ve todo y registra cambios en clientes, cobros, tareas y finanzas.' : 'Ve todo, gestiona dispositivos y reintenta avisos.' },
  lectura: { label: 'Lectura', tone: 'neutral', description: 'Solo ve: no puede cambiar nada.' },
};

/** Grupos del registro de actividad, por prefijo de la acción. */
export const auditGroups: { prefix: string; label: string; icon: IconName }[] = [
  { prefix: 'auth.', label: 'Sesiones', icon: 'key' },
  { prefix: 'user.', label: 'Usuarios', icon: 'users' },
  { prefix: 'device.', label: 'Dispositivos', icon: 'router' },
  { prefix: 'whatsapp.', label: 'WhatsApp', icon: 'message' },
  { prefix: 'recipient.', label: 'Destinatarios', icon: 'bell' },
  { prefix: 'rule.', label: 'Plantillas', icon: 'fileText' },
  { prefix: 'message.', label: 'Avisos', icon: 'send' },
];

export const auditTone = (action: string): Tone => action === 'auth.login_failed' ? 'bad' : action.endsWith('.delete') || action.endsWith('_cleared') ? 'warn' : 'neutral';
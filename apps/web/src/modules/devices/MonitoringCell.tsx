import { LinkStateBadge } from '@/components/monitoring';
import { metric } from '@/lib/format';
import type { Device, DeviceStateSummary } from '@/types';
import { LOCAL_DEMO_MODE } from '@/lib/runtime';

/** Por qué un dispositivo no se monitorea (o `null` si sí se monitorea). */
export function monitoringSituation(device: Device): { label: string; hint: string } {
  if (!device.monitoringEnabled) return { label: 'Excluido', hint: 'Marcado para no monitorear.' };
  if (!device.ipAddress) return { label: 'Sin IP', hint: 'Agrega una IP para poder monitorearlo.' };
  if (device.status === 'inactivo') return { label: 'Inactivo', hint: 'Los equipos inactivos no se monitorean.' };
  if (LOCAL_DEMO_MODE) return { label: 'Solo inventario', hint: 'El modo local no mide la red; las métricas requieren conectar el backend.' };
  return { label: 'Sin datos aún', hint: 'Aparecerá tras el primer chequeo del motor de monitoreo.' };
}

/** Celda de la tabla: estado medido (con latencia) o el motivo por el que no se monitorea. */
export function MonitoringCell({ device, state }: { device: Device; state?: DeviceStateSummary }) {
  if (state && state.state !== 'unknown') return <span className="monitor-cell">
    <LinkStateBadge state={state.state} />
    {state.state !== 'offline' && state.latencyMs !== null && <span className="muted small">{metric(state.latencyMs, 'ms')}</span>}
  </span>;
  const situation = monitoringSituation(device);
  return <span className="monitor-chip" title={situation.hint}>{situation.label}</span>;
}

import { Link } from 'react-router-dom';
import { Icon } from '@/components/Icon';
import { Badge, EmptyState } from '@/components/ui';
import { eventSeverity, eventType, linkState } from '@/lib/labels';
import { formatUtc, timeAgo } from '@/lib/format';
import type { LinkState, MonitorStatus, NetworkEvent } from '@/types';
import { LOCAL_DEMO_MODE } from '@/lib/runtime';

/** Estado de red medido, con icono y texto (nunca solo color). */
export function LinkStateBadge({ state }: { state: LinkState }) {
  const meta = linkState[state];
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}

/** Lista compacta de eventos: tipo, mensaje y hace cuánto. */
export function EventList({ events, showDevice = true, empty = 'Sin eventos todavía.' }: { events: NetworkEvent[]; showDevice?: boolean; empty?: string }) {
  if (events.length === 0) return <EmptyState icon="history" title={empty} />;
  return <ul className="activity event-list">
    {events.map(event => {
      const meta = eventType[event.type];
      return <li key={event.id}>
        <span className={`activity-icon ${eventSeverity[event.severity].tone}`}><Icon name={meta.icon} size={14} /></span>
        <div>
          <p>{showDevice && event.deviceId && event.deviceName
            ? <><Link to={`/admin/dispositivos/${event.deviceId}`}><b>{event.deviceName}</b></Link> · {meta.label}</>
            : <b>{meta.label}</b>}</p>
          <span title={formatUtc(event.createdAt)}>{event.message} · {timeAgo(event.createdAt)}</span>
        </div>
      </li>;
    })}
  </ul>;
}

/**
 * Aviso cuando el proceso de monitoreo no está en marcha. Sin él, ninguna cifra es actual,
 * así que se dice explícitamente en lugar de mostrar datos viejos como si fueran en vivo.
 */
export function MonitorStoppedNotice({ status }: { status: MonitorStatus | null }) {
  if (LOCAL_DEMO_MODE) return <div className="monitor-notice" role="status">
    <Icon name="activity" size={18} />
    <div><strong>Modo local: sin mediciones de red</strong><p>Puedes registrar dispositivos y revisar el sistema. Las métricas en vivo requieren conectar el backend y el motor de monitoreo.</p></div>
  </div>;
  if (status?.running) return null;
  const neverRan = !status?.lastCycleAt;
  return <div className="monitor-notice" role="status">
    <Icon name="alert" size={18} />
    <div>
      <strong>{neverRan ? 'El motor de monitoreo no se ha iniciado' : 'El motor de monitoreo está detenido'}</strong>
      <p>{neverRan
        ? 'Inícialo en la máquina que alcanza tus equipos: '
        : `Último chequeo ${timeAgo(status!.lastCycleAt!)} (${formatUtc(status!.lastCycleAt!)}). Los estados mostrados pueden no estar al día. Para reanudarlo: `}
        <code>python -m app.workers.monitor</code> (carpeta <code>backend/</code>).</p>
    </div>
  </div>;
}

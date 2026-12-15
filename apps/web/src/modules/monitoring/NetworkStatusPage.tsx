import { Link } from 'react-router-dom';
import { devicesApi } from '@/api/devices';
import { LIVE_REFRESH_MS, monitoringApi, useMonitorStatus } from '@/api/monitoring';
import { useApi } from '@/api/useApi';
import { ApiErrorState } from '@/components/ApiErrorState';
import { Icon, type IconName } from '@/components/Icon';
import { EventList, LinkStateBadge, MonitorStoppedNotice } from '@/components/monitoring';
import { EmptyState, PageHeader, Panel } from '@/components/ui';
import { deviceKind } from '@/lib/labels';
import { metric, timeAgo } from '@/lib/format';
import type { Tone } from '@/lib/labels';
import type { MonitoringOverview } from '@/types';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Frase principal: lo primero que debe leer el operador. */
function headline(overview: MonitoringOverview): { title: string; text: string; tone: Tone; icon: IconName } {
  if (overview.monitored === 0) return { title: 'Ningún equipo en monitoreo', text: 'Registra equipos con IP y monitoreo activado.', tone: 'neutral', icon: 'router' };
  if (overview.overall === 'unknown') return { title: 'Esperando las primeras mediciones', text: 'El estado aparecerá tras el primer chequeo.', tone: 'neutral', icon: 'clock' };
  if (overview.offline > 0) return { title: `${plural(overview.offline, 'equipo fuera de línea', 'equipos fuera de línea')}`, text: 'Revisa la lista de atención.', tone: 'bad', icon: 'wifiOff' };
  if (overview.degraded > 0) return { title: `${plural(overview.degraded, 'equipo con rendimiento degradado', 'equipos con rendimiento degradado')}`, text: 'Responden, pero con latencia o pérdida altas.', tone: 'warn', icon: 'alert' };
  return { title: 'Toda la red responde con normalidad', text: `${plural(overview.online, 'equipo en línea', 'equipos en línea')}.`, tone: 'ok', icon: 'check' };
}

/**
 * Inicio del panel: estado de la infraestructura con datos reales del motor de monitoreo.
 * Se refresca solo; si el motor está detenido lo dice en lugar de mostrar cifras viejas como actuales.
 */
export default function NetworkStatusPage() {
  const { data: status } = useMonitorStatus();
  const { data: overview, error, loading, reload } = useApi(() => monitoringApi.overview(), [], { refreshMs: LIVE_REFRESH_MS });
  const { data: devices } = useApi(() => devicesApi.list(), []);

  const registered = devices?.length ?? 0;
  const withoutIp = devices?.filter(device => device.monitoringEnabled && !device.ipAddress).length ?? 0;
  const excluded = devices?.filter(device => !device.monitoringEnabled || device.status === 'inactivo').length ?? 0;

  return <>
    <PageHeader title="Estado de la red"
      note={status?.lastCycleAt ? <>Último chequeo {timeAgo(status.lastCycleAt)} · se actualiza solo</> : 'Qué funciona, qué está fallando y qué necesita atención.'}
      actions={<Link className="btn btn-secondary" to="/admin/dispositivos"><Icon name="router" size={16} />Dispositivos</Link>} />

    <MonitorStoppedNotice status={status} />

    {error && !overview ? <ApiErrorState error={error} onRetry={reload} />
      : loading && !overview ? <p className="muted small" role="status">Cargando estado de la red…</p>
      : overview && registered === 0 && devices ? <EmptyState icon="router" title="Aún no hay dispositivos" text="Registra tu primer equipo de red para empezar a monitorearlo."
        action={<Link className="btn btn-primary btn-sm" to="/admin/dispositivos"><Icon name="plus" size={14} />Registrar dispositivo</Link>} />
      : overview && <>
        <HealthSummary overview={overview} />

        <div className="dash-grid monitor-grid">
          <Panel title="Necesita atención" icon="alert">
            {overview.alerts.length === 0
              ? <EmptyState icon="check" title={overview.overall === 'unknown' ? 'Sin datos todavía' : 'Nada que atender'} text={overview.overall === 'unknown' ? undefined : 'Todos los equipos monitoreados responden con normalidad.'} />
              : <ul className="attention-list">
                {overview.alerts.map(alert => <li key={alert.deviceId}>
                  <span className={`connection-icon tone-${alert.state === 'offline' ? 'bad' : 'warn'}`}><Icon name={deviceKind[alert.kind].icon} size={16} /></span>
                  <Link to={`/admin/dispositivos/${alert.deviceId}`} className="attention-main">
                    <strong>{alert.name}{alert.maintenance && <span className="muted"> · en mantenimiento</span>}</strong>
                    <span><span className="mono">{alert.ipAddress}</span>{alert.location ? ` · ${alert.location}` : ''} · {alert.since ? `desde ${timeAgo(alert.since).replace('hace ', '')}` : ''}
                      {alert.state === 'degraded' && ` · ${metric(alert.latencyMs, 'ms')} · ${metric(alert.lossPct, '% pérdida', 0)}`}</span>
                  </Link>
                  <LinkStateBadge state={alert.state} />
                </li>)}
              </ul>}
          </Panel>

          <Panel title="Eventos recientes" icon="history" action={<Link className="panel-link" to="/admin/eventos">Ver historial <Icon name="chevronRight" size={15} /></Link>}>
            <EventList events={overview.recentEvents} />
          </Panel>
        </div>

        {devices && <p className="inventory-foot muted small">
          {plural(registered, 'dispositivo registrado', 'dispositivos registrados')} · {overview.monitored} en monitoreo
          {withoutIp > 0 && <> · {withoutIp} sin IP</>}{excluded > 0 && <> · {excluded} excluidos o inactivos</>}
          {' · '}<Link to="/admin/dispositivos">Gestionar</Link>
        </p>}
      </>}
  </>;
}

function HealthSummary({ overview }: { overview: MonitoringOverview }) {
  const head = headline(overview);
  const alerts = overview.offline + overview.degraded;
  // Sin mediciones no hay conteos: "0 fuera de línea" afirmaría algo que no se sabe.
  const measured = overview.overall !== 'unknown';
  const count = (value: number) => measured ? `${value}` : '—';
  const stats: { label: string; value: string; hint?: string; tone?: Tone }[] = [
    { label: 'En línea', value: count(overview.online + overview.degraded), hint: `de ${overview.monitored}`, tone: measured ? 'ok' : undefined },
    { label: 'Fuera de línea', value: count(overview.offline), tone: overview.offline ? 'bad' : undefined },
    { label: 'Disponibilidad 24 h', value: metric(overview.availability24h, '%', overview.availability24h === 100 ? 0 : 2) },
    { label: 'Latencia media', value: metric(overview.avgLatencyMs, 'ms') },
    { label: 'Pérdida media', value: metric(overview.avgLossPct, '%') },
    { label: 'Alertas activas', value: count(alerts),tone: alerts ? (overview.offline ? 'bad' : 'warn') : undefined },
  ];
  return <section className={`health-summary tone-${head.tone}`} aria-label="Resumen del estado de la red">
    <div className="health-head">
      <span className="health-icon"><Icon name={head.icon} size={20} /></span>
      <div><h2>{head.title}</h2><p>{head.text}{overview.unknown > 0 && overview.overall !== 'unknown' ? ` ${plural(overview.unknown, 'equipo', 'equipos')} aún sin datos.` : ''}</p></div>
    </div>
    <dl className="stat-row">
      {stats.map(stat => <div key={stat.label} className={stat.tone ? `stat tone-${stat.tone}` : 'stat'}>
        <dt>{stat.label}</dt>
        <dd>{stat.value}{stat.hint && <small> {stat.hint}</small>}</dd>
      </div>)}
    </dl>
  </section>;
}

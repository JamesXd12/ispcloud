import { useState } from 'react';
import { LIVE_REFRESH_MS, eventsApi, monitoringApi } from '@/api/monitoring';
import { useApi } from '@/api/useApi';
import { LatencyChart } from '@/components/LatencyChart';
import { EventList, LinkStateBadge } from '@/components/monitoring';
import { EmptyState, Panel, Segmented } from '@/components/ui';
import { formatDuration, formatUtc, metric, timeAgo } from '@/lib/format';
import { monitoringSituation } from '@/modules/devices/MonitoringCell';
import type { Device } from '@/types';

type Range = '24' | '168';

const resolutionLabel: Record<string, string> = {
  recovered: 'Recuperado', monitoring_stopped: 'Se dejó de monitorear', ip_changed: 'Cambió la IP',
};

/** Monitoreo de un dispositivo: estado actual, métricas, gráfico, caídas y eventos. Se refresca solo. */
export function DeviceMonitoringPanel({ device }: { device: Device }) {
  const [range, setRange] = useState<Range>('24');
  const { data, error } = useApi(() => monitoringApi.device(device.id, Number(range)), [device.id, device.ipAddress, device.monitoringEnabled, range], { refreshMs: LIVE_REFRESH_MS });
  const { data: events } = useApi(() => eventsApi.list({ deviceId: device.id, limit: 10 }), [device.id], { refreshMs: LIVE_REFRESH_MS });
  const situation = monitoringSituation(device);

  if (!data) return <Panel title="Monitoreo" icon="activity">
    {error ? <p className="muted small">{error.message}</p> : <p className="muted small" role="status">Cargando monitoreo…</p>}
  </Panel>;

  const hasData = data.lastCheckAt !== null;
  const stats: [string, string, string?][] = [
    ['Latencia', metric(data.latencyMs, 'ms'), data.lastRttMinMs !== null ? `mín ${metric(data.lastRttMinMs, 'ms')} · máx ${metric(data.lastRttMaxMs, 'ms')}` : undefined],
    ['Pérdida', metric(data.lossPct, '%', 0)],
    ['Disponibilidad 24 h', metric(data.availability24h, '%', 2)],
    ['Disponibilidad 7 d', metric(data.availability7d, '%', 2)],
    [data.state === 'offline' ? 'Fuera de línea desde' : 'En línea desde', data.state === 'offline' ? (data.since ? formatDuration((Date.now() - new Date(data.since).getTime()) / 1000) : '—') : data.upSince ? formatDuration((Date.now() - new Date(data.upSince).getTime()) / 1000) : '—',
      (data.state === 'offline' ? data.since : data.upSince) ? formatUtc((data.state === 'offline' ? data.since : data.upSince)!) : undefined],
  ];

  return <>
    <Panel title="Monitoreo" icon="activity" className="device-monitoring"
      action={hasData ? <span className="monitor-head"><LinkStateBadge state={data.state} /><span className="muted small">Chequeado {timeAgo(data.lastCheckAt!)}</span></span> : undefined}>
      {!data.monitored ? <EmptyState icon="activity" title={situation.label} text={situation.hint} />
        : !hasData ? <EmptyState icon="clock" title="Esperando el primer chequeo" text="El motor de monitoreo chequea los equipos cada pocos segundos; si no está en marcha, el aviso del inicio indica cómo iniciarlo." />
        : <>
          <dl className="stat-row compact">
            {stats.map(([label, value, hint]) => <div key={label} className="stat"><dt>{label}</dt><dd>{value}</dd>{hint && <span className="stat-hint">{hint}</span>}</div>)}
          </dl>
          {data.lastError && <p className="form-hint warn">{data.lastError}</p>}
          <div className="chart-head">
            <h3>Latencia</h3>
            <Segmented label="Periodo" value={range} onChange={setRange} options={[{ value: '24', label: '24 h' }, { value: '168', label: '7 días' }]} />
          </div>
          <LatencyChart points={data.series} thresholdMs={data.latencyWarnMs} />
        </>}
    </Panel>

    <div className="detail-grid device-history">
      <Panel title="Historial de desconexiones" icon="wifiOff">
        {data.incidents.length === 0 ? <EmptyState icon="check" title="Sin desconexiones registradas" /> :
          <ul className="incident-list">
            {data.incidents.map(incident => <li key={incident.id} className={incident.endedAt ? '' : 'open'}>
              <div>
                <strong>{formatUtc(incident.startedAt)}</strong>
                <span>{incident.endedAt ? `${resolutionLabel[incident.resolution ?? ''] ?? 'Cerrado'} · ${formatUtc(incident.endedAt)}` : 'Sigue fuera de línea'}</span>
              </div>
              <span className="incident-duration">{formatDuration(incident.durationSeconds)}</span>
            </li>)}
          </ul>}
      </Panel>
      <Panel title="Eventos del equipo" icon="history">
        <EventList events={events ?? []} showDevice={false} />
      </Panel>
    </div>
  </>;
}

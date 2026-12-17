import { useState } from 'react';
import { Icon } from '@/components/Icon';
import { Badge, InfoList } from '@/components/ui';
import { isNetworkConnected, useConnectionStatus } from '@/integrations';
import { formatDate } from '@/lib/format';
import { useAppData } from '@/lib/useAppData';
import type { Service } from '@/types';

/** Calidad de la potencia óptica RX según rangos habituales en GPON. */
function rxQuality(rx: number) {
  if (rx > -8 || rx < -27) return { label: 'Fuera de rango', tone: 'bad' as const };
  if (rx < -25) return { label: 'Al límite', tone: 'warn' as const };
  return { label: 'Óptima', tone: 'ok' as const };
}

/** Datos técnicos de una conexión; el estado en vivo solo aparece si la red está conectada. */
export function ConnectionCard({ service, onEdit }: { service: Service; onEdit?: () => void }) {
  const { networkDevices, customers } = useAppData();
  const connected = isNetworkConnected();
  const [refresh, setRefresh] = useState(0);
  const ownerStatus = customers.find(customer => customer.id === service.customerId)?.status;
  const { status, loading } = useConnectionStatus(service, `${refresh}-${ownerStatus}`);
  const device = networkDevices.find(item => item.id === service.deviceId);
  const quality = status?.rxPower !== undefined ? rxQuality(status.rxPower) : null;

  return <article className="connection-card">
    <header>
      <div className="connection-title">
        <span className="connection-icon"><Icon name={service.type === 'Radio' ? 'wifi' : 'cable'} size={17} /></span>
        <div><strong>{service.type}</strong><span>{service.ip}</span></div>
      </div>
      <div className="connection-tools">
        {connected && <button className="btn btn-ghost btn-icon btn-sm" onClick={() => setRefresh(value => value + 1)} aria-label="Consultar estado" disabled={loading}><Icon name="refresh" size={15} className={loading ? 'spin' : ''} /></button>}
        {onEdit && <button data-write className="btn btn-ghost btn-icon btn-sm" onClick={onEdit} aria-label="Editar conexión"><Icon name="edit" size={15} /></button>}
      </div>
    </header>
    <div className="live-status">
      {!connected ? <span className="muted small">Estado en vivo no disponible: la red aún no está conectada.</span>
        : loading || !status ? <span className="skeleton" /> : <>
        <span className={`link-state ${status.state}`}><Icon name={status.state === 'online' ? 'wifi' : 'wifiOff'} size={15} />{status.state === 'online' ? 'En línea' : status.state === 'offline' ? 'Sin conexión' : 'Desconocido'}</span>
        {status.rxPower !== undefined && quality && <span className="rx">RX <b>{status.rxPower.toFixed(1)} dBm</b> <Badge tone={quality.tone} dot={false}>{quality.label}</Badge></span>}
        {status.uptime && <span className="uptime">Activo hace {status.uptime}</span>}
        <span className="source-tag" title="Origen del dato">{status.source}</span>
      </>}
    </div>
    <InfoList items={[
      ['Equipo de red', device ? `${device.name} · ${device.vendor}` : 'Sin asignar'],
      ['Puerto / sector', service.port ?? '—'],
      ['Usuario PPPoE', service.pppoeUser ?? '—'],
      ['ONU', service.onu === '-' ? '—' : service.onu],
      ['Serial', service.serial ?? '—'],
      ['MAC', <span className="mono">{service.mac ?? '—'}</span>],
      ['Router / CPE', service.routerModel ?? '—'],
      ['Instalado', formatDate(service.installedAt)],
    ]} />
  </article>;
}

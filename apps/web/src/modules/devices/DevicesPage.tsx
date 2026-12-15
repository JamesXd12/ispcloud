import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { devicesApi } from '@/api/devices';
import { LIVE_REFRESH_MS, monitoringApi } from '@/api/monitoring';
import { useApi } from '@/api/useApi';
import { ApiErrorState } from '@/components/ApiErrorState';
import { Icon } from '@/components/Icon';
import { Badge, DataTable, EmptyState, PageHeader, SearchInput, Segmented, type SegmentOption } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { deviceKind, deviceStatus } from '@/lib/labels';
import { normalize } from '@/lib/format';
import { DeviceForm } from '@/modules/devices/DeviceForm';
import { MonitoringCell } from '@/modules/devices/MonitoringCell';
import type { Device, DeviceKind } from '@/types';

type KindFilter = 'todos' | DeviceKind;

/** Inventario de dispositivos de red guardado en el backend. */
export default function DevicesPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const kindFilter = (params.get('tipo') as KindFilter | null) ?? 'todos';
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const canEdit = useAuth().can('operador');
  const { data: devices, error, loading, reload } = useApi(() => devicesApi.list(), []);
  const { data: states } = useApi(() => monitoringApi.states(), [devices], { refreshMs: LIVE_REFRESH_MS });
  const stateById = new Map((states ?? []).map(state => [state.deviceId, state]));

  const all = devices ?? [];
  const byId = new Map(all.map(device => [device.id, device]));
  const q = normalize(query);
  const rows = all.filter(device => (kindFilter === 'todos' || device.kind === kindFilter)
    && (!q || normalize([device.name, device.ipAddress, device.macAddress, device.serialNumber, device.brand, device.model, device.location].filter(Boolean).join(' ')).includes(q)));
  const kindOptions: SegmentOption<KindFilter>[] = [
    { value: 'todos', label: 'Todos', count: all.length },
    ...(Object.keys(deviceKind) as DeviceKind[])
      .map(kind => ({ value: kind, label: deviceKind[kind].label, count: all.filter(device => device.kind === kind).length }))
      .filter(option => option.count > 0 || option.value === kindFilter),
  ];
  const setKind = (value: KindFilter) => setParams(current => { if (value === 'todos') current.delete('tipo'); else current.set('tipo', value); return current; }, { replace: true });

  return <>
    <PageHeader title="Dispositivos" note="Inventario de equipos de la red: OLT, ONU, MikroTik, routers, switches y servidores."
      actions={canEdit && <button className="btn btn-primary" onClick={() => setCreating(true)} disabled={!!error && !devices}><Icon name="plus" size={16} />Nuevo dispositivo</button>} />

    {error && !devices ? <ApiErrorState error={error} onRetry={reload} />
      : loading && !devices ? <p className="muted small" role="status">Cargando dispositivos…</p>
      : all.length === 0 ? <EmptyState icon="router" title="Aún no hay dispositivos" text="Registra tu primer equipo de red: el router de borde, una OLT o un switch."
        action={canEdit && <button className="btn btn-primary btn-sm" onClick={() => setCreating(true)}><Icon name="plus" size={14} />Nuevo dispositivo</button>} />
      : <>
        <div className="toolbar">
          <SearchInput value={query} onChange={setQuery} placeholder="Nombre, IP, MAC, serie, marca o ubicación" label="Buscar dispositivos" />
        </div>
        <Segmented options={kindOptions} value={kindFilter} onChange={setKind} label="Filtrar por tipo" />
        <DataTable<Device> rows={rows} pageSize={15} emptyMessage="Ningún dispositivo coincide con la búsqueda." onRowClick={device => navigate(`/admin/dispositivos/${device.id}`)} columns={[
          { header: 'Dispositivo', sortValue: device => device.name, render: device => <div className="device-identity">
            <span className="connection-icon"><Icon name={deviceKind[device.kind].icon} size={16} /></span>
            <div className="cell-stack"><Link className="strong" to={`/admin/dispositivos/${device.id}`}>{device.name}</Link><span>{deviceKind[device.kind].label}{device.parentId && byId.get(device.parentId) ? ` · depende de ${byId.get(device.parentId)?.name}` : ''}</span></div>
          </div> },
          { header: 'IP', sortValue: device => device.ipAddress ?? '', render: device => device.ipAddress ? <span className="mono">{device.ipAddress}</span> : <span className="muted">—</span> },
          { header: 'Marca / modelo', className: 'hide-md', sortValue: device => `${device.brand ?? ''} ${device.model ?? ''}`, render: device => [device.brand, device.model].filter(Boolean).join(' · ') || <span className="muted">—</span> },
          { header: 'Ubicación', className: 'hide-lg', sortValue: device => device.location ?? '', render: device => device.location ?? <span className="muted">—</span> },
          { header: 'Estado', sortValue: device => device.status, render: device => <Badge tone={deviceStatus[device.status].tone}>{deviceStatus[device.status].label}</Badge> },
          { header: 'Monitoreo', className: 'hide-md', render: device => <MonitoringCell device={device} state={stateById.get(device.id)} /> },
        ]} />
      </>}

    {creating && <DeviceForm devices={all} onClose={() => setCreating(false)} onSaved={saved => { void reload(); navigate(`/admin/dispositivos/${saved.id}`); }} />}
  </>;
}

import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ApiError } from '@/api/client';
import { devicesApi } from '@/api/devices';
import { useApi } from '@/api/useApi';
import { ApiErrorState } from '@/components/ApiErrorState';
import { Icon } from '@/components/Icon';
import { MapPicker } from '@/components/MapPicker';
import { ConfirmDialog } from '@/components/overlays';
import { notify } from '@/components/Toast';
import { Badge, EmptyState, InfoList, Panel } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { deviceKind, deviceStatus } from '@/lib/labels';
import { formatUtc } from '@/lib/format';
import { DeviceForm } from '@/modules/devices/DeviceForm';
import { DeviceMonitoringPanel } from '@/modules/devices/DeviceMonitoringPanel';

const dash = <span className="muted">—</span>;

/** Ficha individual de un dispositivo. */
export default function DeviceDetailPage() {
  const { deviceId = '' } = useParams();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const canEdit = useAuth().can('operador');
  const { data: devices, error, loading, reload } = useApi(() => devicesApi.list(), [deviceId]);
  const device = devices?.find(item => item.id === deviceId);

  if (error && !devices) return <ApiErrorState error={error} onRetry={reload} />;
  if (loading && !devices) return <p className="muted small" role="status">Cargando dispositivo…</p>;
  if (!device || !devices) return <EmptyState icon="router" title="Dispositivo no encontrado" text="Puede que se haya eliminado."
    action={<Link className="btn btn-secondary btn-sm" to="/admin/dispositivos">Ver dispositivos</Link>} />;

  const parent = devices.find(item => item.id === device.parentId);
  const children = devices.filter(item => item.parentId === device.id);
  const point = device.latitude !== null && device.longitude !== null ? { lat: device.latitude, lng: device.longitude } : null;

  async function remove() {
    if (!device) return;
    try {
      await devicesApi.remove(device.id);
      notify(`Dispositivo «${device.name}» eliminado`);
      navigate('/admin/dispositivos');
    } catch (caught) {
      notify(caught instanceof ApiError ? caught.message : 'No se pudo eliminar el dispositivo.', 'bad');
    }
  }

  return <>
    <nav className="breadcrumb" aria-label="Ruta"><Link to="/admin/dispositivos">Dispositivos</Link><Icon name="chevronRight" size={14} /><span>{device.name}</span></nav>
    <header className="profile-header">
      <span className="device-avatar"><Icon name={deviceKind[device.kind].icon} size={24} /></span>
      <div className="profile-title">
        <h1>{device.name} <Badge tone={deviceStatus[device.status].tone}>{deviceStatus[device.status].label}</Badge></h1>
        <p>{deviceKind[device.kind].label}{device.ipAddress ? <> · <span className="mono">{device.ipAddress}</span></> : null}{device.location ? ` · ${device.location}` : ''}</p>
      </div>
      <div className="page-actions">
        {canEdit && <><button className="btn btn-ghost danger-text" onClick={() => setDeleting(true)}><Icon name="trash" size={16} />Eliminar</button>
        <button className="btn btn-primary" onClick={() => setEditing(true)}><Icon name="edit" size={16} />Editar</button></>}
      </div>
    </header>

    <DeviceMonitoringPanel device={device} />

    <div className="detail-grid device-info">
      <Panel title="Datos del equipo" icon="router">
        <InfoList items={[
          ['Tipo', deviceKind[device.kind].label],
          ['Marca', device.brand ?? dash],
          ['Modelo', device.model ?? dash],
          ['Dirección IP', device.ipAddress ? <span className="mono">{device.ipAddress}</span> : dash],
          ['MAC', device.macAddress ? <span className="mono">{device.macAddress}</span> : dash],
          ['Número de serie', device.serialNumber ? <span className="mono">{device.serialNumber}</span> : dash],
          ['Depende de', parent ? <Link to={`/admin/dispositivos/${parent.id}`}>{parent.name}</Link> : dash],
          ['Registrado', formatUtc(device.createdAt)],
          ['Última edición', formatUtc(device.updatedAt)],
        ]} />
        {device.description && <p className="device-description">{device.description}</p>}
      </Panel>

      <div className="dash-side">
        <Panel title="Ubicación" icon="mapPin">
          {point ? <>
            <MapPicker value={point} height={240} label={`Ubicación de ${device.name}`} />
            <p className="muted small mono map-coords">{point.lat.toFixed(6)}, {point.lng.toFixed(6)}</p>
          </> : <EmptyState icon="mapPin" title="Sin coordenadas" text="Edita el dispositivo para marcar su ubicación en el mapa." />}
        </Panel>

        {children.length > 0 && <Panel title={`Equipos que dependen de este (${children.length})`} icon="layers">
          <ul className="plain-list">
            {children.map(child => <li key={child.id}><Link to={`/admin/dispositivos/${child.id}`}>{child.name}</Link> <span className="muted">· {deviceKind[child.kind].label}</span></li>)}
          </ul>
        </Panel>}
      </div>
    </div>

    {editing && <DeviceForm device={device} devices={devices} onClose={() => setEditing(false)} onSaved={() => void reload()} />}
    {deleting && <ConfirmDialog title="Eliminar dispositivo" onConfirm={() => void remove()} onClose={() => setDeleting(false)}
      text={<>Se eliminará <b>{device.name}</b> del inventario.{children.length === 1 ? ' El equipo que depende de él quedará sin dependencia.' : children.length > 1 ? ` Los ${children.length} equipos que dependen de él quedarán sin dependencia.` : ''} Esta acción no se puede deshacer.</>} />}
  </>;
}

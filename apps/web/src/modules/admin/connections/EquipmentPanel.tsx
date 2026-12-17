import { useState, type FormEvent } from 'react';
import { Icon } from '@/components/Icon';
import { ConfirmDialog } from '@/components/overlays';
import { FormDialog, FormFooter } from '@/components/RecordForms';
import { notify } from '@/components/Toast';
import { Panel } from '@/components/ui';
import { deleteNetworkDevice, newId, saveNetworkDevice } from '@/lib/repository';
import { useAppData } from '@/lib/useAppData';
import { isValidIp } from '@/lib/validation';
import type { NetworkDevice, NetworkDeviceKind } from '@/types';

const VENDORS: NetworkDevice['vendor'][] = ['MikroTik', 'Huawei', 'ZTE', 'VSOL', 'Otro'];

/** Routers y OLT a los que se asignan las conexiones de clientes. Es un registro: no se conecta a los equipos. */
export function EquipmentPanel() {
  const { networkDevices, services } = useAppData();
  const [editing, setEditing] = useState<NetworkDevice | 'new' | null>(null);
  const [toDelete, setToDelete] = useState<NetworkDevice | null>(null);
  const usage = (id: string) => services.filter(service => service.deviceId === id).length;

  return <Panel title="Equipos de red" icon="router" className="integrations-panel"
    action={<button data-write className="btn btn-ghost btn-sm" onClick={() => setEditing('new')}><Icon name="plus" size={14} />Agregar</button>}>
    {networkDevices.length === 0 ? <p className="muted small">Registra tus routers y OLT para indicar a cuál está conectado cada cliente.</p> :
      <ul className="nearby-list">{networkDevices.map(device => <li key={device.id}>
        <span>{device.name}<small>{device.kind === 'olt' ? 'OLT' : 'Router'} · {device.vendor} · {usage(device.id)} {usage(device.id) === 1 ? 'conexión' : 'conexiones'}</small></span>
        <div className="row-buttons" data-write>
          <button className="btn btn-ghost btn-icon btn-sm" onClick={() => setEditing(device)} aria-label={`Editar ${device.name}`}><Icon name="edit" size={15} /></button>
          <button className="btn btn-ghost btn-icon btn-sm danger-text" onClick={() => usage(device.id) ? notify('Tiene conexiones asignadas: cámbialas de equipo antes de eliminarlo.', 'bad') : setToDelete(device)} aria-label={`Eliminar ${device.name}`}><Icon name="trash" size={15} /></button>
        </div>
      </li>)}</ul>}
    <p className="muted small nearby-note">Solo es un registro: el panel no se conecta a estos equipos ni muestra su estado.</p>
    {editing && <EquipmentForm device={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    {toDelete && <ConfirmDialog title="Eliminar equipo" text={<>Se eliminará <b>{toDelete.name}</b> del registro.</>}
      onConfirm={() => { deleteNetworkDevice(toDelete.id); notify('Equipo eliminado'); }} onClose={() => setToDelete(null)} />}
  </Panel>;
}

function EquipmentForm({ device, onClose }: { device?: NetworkDevice; onClose: () => void }) {
  const [name, setName] = useState(device?.name ?? '');
  const [kind, setKind] = useState<NetworkDeviceKind>(device?.kind ?? 'router');
  const [vendor, setVendor] = useState<NetworkDevice['vendor']>(device?.vendor ?? 'MikroTik');
  const [host, setHost] = useState(device?.host ?? '');
  const [location, setLocation] = useState(device?.location ?? '');
  const [error, setError] = useState('');

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) return setError('Escribe un nombre.');
    if (host.trim() && !isValidIp(host.trim())) return setError('La dirección IP no es válida.');
    saveNetworkDevice({ id: device?.id ?? newId('eq'), name: name.trim(), kind, vendor, host: host.trim(), location: location.trim() });
    notify(device ? 'Equipo actualizado' : 'Equipo agregado');
    onClose();
  }

  return <FormDialog title={device ? 'Editar equipo' : 'Nuevo equipo'} onClose={onClose}>
    <form className="record-form" onSubmit={submit}>
      <label>Nombre<input required maxLength={60} value={name} onChange={event => setName(event.target.value)} placeholder="Ej. OLT Centro" /></label>
      <div className="form-grid">
        <label>Tipo<select value={kind} onChange={event => setKind(event.target.value as NetworkDeviceKind)}><option value="router">Router</option><option value="olt">OLT</option></select></label>
        <label>Marca<select value={vendor} onChange={event => setVendor(event.target.value as NetworkDevice['vendor'])}>{VENDORS.map(item => <option key={item}>{item}</option>)}</select></label>
      </div>
      <div className="form-grid">
        <label>Dirección IP <span className="optional">opcional</span><input value={host} onChange={event => setHost(event.target.value)} inputMode="decimal" placeholder="10.0.0.1" /></label>
        <label>Ubicación <span className="optional">opcional</span><input maxLength={80} value={location} onChange={event => setLocation(event.target.value)} placeholder="Nodo, torre o sector" /></label>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <FormFooter onCancel={onClose} submitLabel="Guardar equipo" />
    </form>
  </FormDialog>;
}

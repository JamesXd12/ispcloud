import { useState, type FormEvent } from 'react';
import { ApiError } from '@/api/client';
import { devicesApi } from '@/api/devices';
import { Field } from '@/components/FormField';
import { Icon } from '@/components/Icon';
import { MapPicker } from '@/components/MapPicker';
import { Modal } from '@/components/overlays';
import { notify } from '@/components/Toast';
import { deviceKind, deviceStatus } from '@/lib/labels';
import type { Device, DeviceInput, DeviceKind, DeviceStatus } from '@/types';

const emptyInput: DeviceInput = {
  kind: 'mikrotik', name: '', brand: null, model: null, ipAddress: null, macAddress: null, serialNumber: null,
  location: null, latitude: null, longitude: null, description: null, status: 'activo', monitoringEnabled: true, parentId: null,
};

/** Texto de un input → `null` si está vacío (así lo espera la API). */
const orNull = (value: string) => value.trim() || null;


/**
 * Alta y edición de un dispositivo. La validación (IP, MAC, coordenadas, IP repetida,
 * dependencia) la hace el backend; aquí se muestran sus mensajes junto a cada campo.
 */
export function DeviceForm({ device, devices, onClose, onSaved }: { device?: Device; devices: Device[]; onClose: () => void; onSaved: (device: Device) => void }) {
  const [form, setForm] = useState<DeviceInput>(() => device ? { ...device } : emptyInput);
  const [coords, setCoords] = useState({ lat: device?.latitude?.toString() ?? '', lng: device?.longitude?.toString() ?? '' });
  const [showMap, setShowMap] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof DeviceInput>(key: K, value: DeviceInput[K]) => setForm(current => ({ ...current, [key]: value }));
  const text = (key: 'name' | 'brand' | 'model' | 'ipAddress' | 'macAddress' | 'serialNumber' | 'location' | 'description') => ({
    value: form[key] ?? '',
    onChange: (event: { target: { value: string } }) => set(key, event.target.value),
  });
  const parentOptions = devices.filter(item => item.id !== device?.id);
  const point = coords.lat && coords.lng && !Number.isNaN(+coords.lat) && !Number.isNaN(+coords.lng) ? { lat: +coords.lat, lng: +coords.lng } : null;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(''); setFields({});
    const latitude = coords.lat.trim() === '' ? null : Number(coords.lat);
    const longitude = coords.lng.trim() === '' ? null : Number(coords.lng);
    if (Number.isNaN(latitude) || Number.isNaN(longitude)) { setFields({ latitude: 'Usa números decimales, p. ej. -0.95123.' }); return; }
    const input: DeviceInput = {
      ...form, name: form.name.trim(), brand: orNull(form.brand ?? ''), model: orNull(form.model ?? ''), ipAddress: orNull(form.ipAddress ?? ''),
      macAddress: orNull(form.macAddress ?? ''), serialNumber: orNull(form.serialNumber ?? ''), location: orNull(form.location ?? ''),
      description: orNull(form.description ?? ''), latitude, longitude, parentId: form.parentId || null,
    };
    setSaving(true);
    try {
      const saved = device ? await devicesApi.update(device.id, input) : await devicesApi.create(input);
      notify(device ? 'Dispositivo actualizado' : `Dispositivo «${saved.name}» registrado`);
      onSaved(saved);
      onClose();
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : null;
      const fieldErrors = apiError?.fields ?? {};
      setFields(fieldErrors);
      // Si el error ya se muestra junto a un campo, abajo solo se pide revisarlos.
      const shownInField = Object.keys(fieldErrors).some(key => key !== '_');
      setError(shownInField ? 'Revisa los campos marcados.' : apiError?.message ?? 'No se pudo guardar el dispositivo.');
    } finally {
      setSaving(false);
    }
  }

  return <Modal title={device ? 'Editar dispositivo' : 'Nuevo dispositivo'} subtitle={device?.name} onClose={onClose}>
    <form className="record-form" onSubmit={submit} noValidate>
      <div className="form-grid">
        <Field label="Tipo" error={fields.kind}>
          <select value={form.kind} onChange={event => set('kind', event.target.value as DeviceKind)}>
            {Object.entries(deviceKind).map(([value, meta]) => <option key={value} value={value}>{meta.label}</option>)}
          </select>
        </Field>
        <Field label="Nombre" error={fields.name}><input required {...text('name')} placeholder="OLT Centro" autoComplete="off" /></Field>
      </div>
      <div className="form-grid">
        <Field label="Marca" optional error={fields.brand}><input {...text('brand')} placeholder="Huawei, MikroTik, Ubiquiti…" /></Field>
        <Field label="Modelo" optional error={fields.model}><input {...text('model')} placeholder="MA5800-X7" /></Field>
      </div>
      <div className="form-grid">
        <Field label="Dirección IP" optional error={fields.ipAddress}><input {...text('ipAddress')} className="mono" placeholder="10.0.0.10" inputMode="decimal" /></Field>
        <Field label="MAC" optional error={fields.macAddress}><input {...text('macAddress')} className="mono" placeholder="AA:BB:CC:DD:EE:FF" /></Field>
      </div>
      <div className="form-grid">
        <Field label="Número de serie" optional error={fields.serialNumber}><input {...text('serialNumber')} className="mono" /></Field>
        <Field label="Estado" error={fields.status}>
          <select value={form.status} onChange={event => set('status', event.target.value as DeviceStatus)}>
            {Object.entries(deviceStatus).map(([value, meta]) => <option key={value} value={value}>{meta.label}</option>)}
          </select>
        </Field>
      </div>
      <Field label="Depende de" optional error={fields.parentId}>
        <select value={form.parentId ?? ''} onChange={event => set('parentId', event.target.value || null)}>
          <option value="">Ninguno</option>
          {parentOptions.map(item => <option key={item.id} value={item.id}>{item.name} · {deviceKind[item.kind].label}</option>)}
        </select>
      </Field>
      <Field label="Ubicación" optional error={fields.location}><input {...text('location')} placeholder="Nodo, torre, rack o dirección" /></Field>
      <div className="form-grid coords-row">
        <Field label="Latitud" optional error={fields.latitude}><input className="mono" inputMode="decimal" value={coords.lat} onChange={event => setCoords(current => ({ ...current, lat: event.target.value }))} placeholder="-0.951230" /></Field>
        <Field label="Longitud" optional error={fields.longitude}><input className="mono" inputMode="decimal" value={coords.lng} onChange={event => setCoords(current => ({ ...current, lng: event.target.value }))} placeholder="-80.451230" /></Field>
      </div>
      <button type="button" className="btn btn-ghost btn-sm map-toggle" onClick={() => setShowMap(value => !value)} aria-expanded={showMap}>
        <Icon name="mapPin" size={15} />{showMap ? 'Ocultar mapa' : 'Elegir en el mapa'}
      </button>
      {showMap && <MapPicker value={point} height={240} label="Ubicación del dispositivo"
        onPick={picked => setCoords({ lat: picked.lat.toString(), lng: picked.lng.toString() })} />}
      <Field label="Descripción" optional error={fields.description}><textarea rows={2} maxLength={2000} {...text('description')} /></Field>
      <label className="check-row"><input type="checkbox" checked={form.monitoringEnabled} onChange={event => set('monitoringEnabled', event.target.checked)} />Incluir en el monitoreo (requiere IP)</label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <footer className="form-footer">
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancelar</button>
        <button className="btn btn-primary" type="submit" disabled={saving}>{saving ? <span className="spinner" /> : null}{saving ? 'Guardando…' : 'Guardar dispositivo'}</button>
      </footer>
    </form>
  </Modal>;
}

import { useState } from 'react';
import { ApiError } from '@/api/client';
import { customersApi, plansApi } from '@/api/resources';
import { useApi } from '@/api/useApi';
import { FormDialog, parseNumber } from '@/components/FormDialog';
import { Field } from '@/components/FormField';
import { Icon } from '@/components/Icon';
import { notify } from '@/components/Toast';
import { money } from '@/lib/format';
import { formatLatLng, parseLatLng } from '@/lib/geo';
import type { Customer, CustomerStatus } from '@/types';

/** Alta y edición de un cliente con su plan. */
export function CustomerForm({ customer, onClose, onSaved }: { customer?: Customer; onClose: () => void; onSaved: (customer: Customer) => void }) {
  const { data: plans } = useApi(() => plansApi.list(), []);
  const [name, setName] = useState(customer?.name ?? '');
  const [phone, setPhone] = useState(customer?.phone ?? '');
  const [planId, setPlanId] = useState(customer?.planId ?? '');
  const [cutDay, setCutDay] = useState(String(customer?.cutDay ?? 5));
  const [status, setStatus] = useState<CustomerStatus>(customer?.status ?? 'activo');
  const [address, setAddress] = useState(customer?.address ?? '');
  const [reference, setReference] = useState(customer?.reference ?? '');
  const [location, setLocation] = useState(customer && customer.lat !== null && customer.lng !== null ? formatLatLng({ lat: customer.lat, lng: customer.lng }) : '');
  const [locating, setLocating] = useState(false);

  function locate() {
    if (!navigator.geolocation) { notify('Este navegador no permite obtener la ubicación', 'bad'); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => { setLocating(false); setLocation(formatLatLng({ lat: coords.latitude, lng: coords.longitude })); },
      () => { setLocating(false); notify('No se pudo obtener la ubicación. Revisa el permiso del navegador.', 'bad'); },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  }

  async function save() {
    const point = location.trim() ? parseLatLng(location) : null;
    if (location.trim() && !point) throw new ApiError('', 400, { lat: 'Pega las coordenadas, por ejemplo -0.9226, -80.4486.' });
    const input = {
      name, phone, planId: planId || null, cutDay: parseNumber(cutDay), status, address: address || null, reference: reference || null,
      lat: point?.lat ?? null, lng: point?.lng ?? null, notes: customer?.notes ?? null,
    };
    // Las notas se guardan en la ficha: al editar no se envían, para no pisar las que otra persona escribió.
    const { notes: _, ...changes } = input;
    const saved = customer ? await customersApi.update(customer.id, changes) : await customersApi.create(input);
    notify(customer ? 'Cliente actualizado' : `Cliente ${saved.code} creado`);
    onSaved(saved);
  }

  return <FormDialog title={customer ? 'Editar cliente' : 'Nuevo cliente'} subtitle={customer?.code} submitLabel={customer ? 'Guardar' : 'Crear cliente'} onSubmit={save} onClose={onClose}>
    {fields => <>
      <Field label="Nombre" error={fields.name}><input value={name} onChange={event => setName(event.target.value)} autoComplete="off" maxLength={120} /></Field>
      <Field label="Teléfono o WhatsApp" error={fields.phone}><input type="tel" value={phone} onChange={event => setPhone(event.target.value)} placeholder="0991234567" autoComplete="off" maxLength={30} /></Field>
      <div className="form-grid">
        <Field label="Plan" error={fields.planId} hint={plans && !plans.length ? 'Aún no hay planes: se crean en Configuración.' : undefined}>
          <select value={planId} onChange={event => setPlanId(event.target.value)}>
            <option value="">Sin plan (no se factura)</option>
            {plans?.map(plan => <option key={plan.id} value={plan.id}>{plan.name} · {money(plan.price)}</option>)}
            {!plans && customer?.planId && <option value={customer.planId}>{customer.planName}</option>}
          </select>
        </Field>
        <Field label="Día de corte" error={fields.cutDay} hint="Día del mes en que vence su factura."><input type="number" inputMode="numeric" min={1} max={31} value={cutDay} onChange={event => setCutDay(event.target.value)} /></Field>
      </div>
      <Field label="Dirección" optional error={fields.address}><input value={address} onChange={event => setAddress(event.target.value)} placeholder="Calle, sector y ciudad" autoComplete="off" maxLength={200} /></Field>
      <Field label="Referencia" optional error={fields.reference}><input value={reference} onChange={event => setReference(event.target.value)} placeholder="Casa verde, frente a la tienda" autoComplete="off" maxLength={200} /></Field>
      <div className="location-field">
        <Field label="Coordenadas" optional error={fields.lat ?? fields.lng}><input value={location} onChange={event => setLocation(event.target.value)} placeholder="-0.9226, -80.4486" autoComplete="off" /></Field>
        <button type="button" className="btn btn-secondary btn-sm" onClick={locate} disabled={locating}><Icon name="crosshair" size={15} />{locating ? 'Buscando…' : 'Estoy en el lugar'}</button>
      </div>
      <Field label="Estado" error={fields.status}>
        <select value={status} onChange={event => setStatus(event.target.value as CustomerStatus)}><option value="activo">Activo</option><option value="cortado">Cortado</option></select>
      </Field>
    </>}
  </FormDialog>;
}

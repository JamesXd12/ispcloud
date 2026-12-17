import { useState, type FormEvent } from 'react';
import { Icon } from '@/components/Icon';
import { MapPicker } from '@/components/MapPicker';
import { notify } from '@/components/Toast';
import { InfoList, Panel } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { directionsUrl, distanceKm, formatLatLng, googleMapsUrl, isValidLatLng, parseLatLng, type LatLng } from '@/lib/geo';
import { saveCustomerLocation } from '@/lib/repository';
import { useAppData } from '@/lib/useAppData';
import type { Customer } from '@/types';

const pointOf = (customer: Customer): LatLng | null => customer.lat !== undefined && customer.lng !== undefined ? { lat: customer.lat, lng: customer.lng } : null;

/** "Ubicación del cliente": dirección, referencia y coordenadas con mapa. */
export function LocationSection({ customer }: { customer: Customer }) {
  const point = pointOf(customer);
  const canEdit = useAuth().can('operador');
  const [editing, setEditing] = useState(!point);
  const neighbors = useNearbyCustomers(customer, point);

  if (editing && canEdit) return <LocationForm customer={customer} onDone={() => setEditing(false)} canCancel={Boolean(point)} />;

  return <div className="location-layout">
    <div className="location-map">
      <MapPicker value={point} height={380} label={`Ubicación de ${customer.name}`} />
    </div>
    <div className="stack">
      <Panel title="Dirección" icon="mapPin" action={<button data-write className="btn btn-secondary btn-sm" onClick={() => setEditing(true)}><Icon name="edit" size={14} />Modificar</button>}>
        <InfoList items={[
          ['Dirección', customer.address ?? '—'],
          ['Sector', customer.sector ?? '—'],
          ['Ciudad', customer.city],
          ['Referencia', customer.reference ?? '—'],
          ['Coordenadas', point ? <span className="mono">{formatLatLng(point)}</span> : 'Sin registrar'],
        ]} />
        {point && <div className="location-actions">
          <a className="btn btn-primary btn-sm" href={googleMapsUrl(point)} target="_blank" rel="noreferrer"><Icon name="external" size={14} />Abrir en Google Maps</a>
          <a className="btn btn-secondary btn-sm" href={directionsUrl(point)} target="_blank" rel="noreferrer"><Icon name="navigation" size={14} />Cómo llegar</a>
          <button className="btn btn-ghost btn-sm" onClick={() => navigator.clipboard?.writeText(formatLatLng(point)).then(() => notify('Coordenadas copiadas'))}>Copiar coordenadas</button>
        </div>}
      </Panel>
      {point && <Panel title="Clientes cercanos" icon="users">
        {neighbors.length === 0 ? <p className="muted small">No hay otros clientes ubicados a menos de 2 km.</p> :
          <ul className="nearby-list">{neighbors.map(item => <li key={item.customer.id}><span>{item.customer.name}<small>{item.customer.sector ?? item.customer.city}</small></span><b>{item.km < 1 ? `${Math.round(item.km * 1000)} m` : `${item.km.toFixed(1)} km`}</b></li>)}</ul>}
        <p className="muted small nearby-note">Útil para agrupar visitas técnicas en una misma ruta.</p>
      </Panel>}
    </div>
  </div>;
}

/** Hasta 5 clientes ubicados a menos de 2 km, del más cercano al más lejano. */
function useNearbyCustomers(customer: Customer, point: LatLng | null) {
  const { customers } = useAppData();
  if (!point) return [];
  return customers.flatMap(other => {
    const otherPoint = pointOf(other);
    if (other.id === customer.id || !otherPoint) return [];
    const km = distanceKm(point, otherPoint);
    return km <= 2 ? [{ customer: other, km }] : [];
  }).sort((a, b) => a.km - b.km).slice(0, 5);
}

function LocationForm({ customer, onDone, canCancel }: { customer: Customer; onDone: () => void; canCancel: boolean }) {
  const [address, setAddress] = useState(customer.address ?? '');
  const [sector, setSector] = useState(customer.sector ?? '');
  const [reference, setReference] = useState(customer.reference ?? '');
  const [lat, setLat] = useState(customer.lat?.toString() ?? '');
  const [lng, setLng] = useState(customer.lng?.toString() ?? '');
  const [error, setError] = useState('');
  const [locating, setLocating] = useState(false);

  const typed = lat.trim() && lng.trim() && isValidLatLng(Number(lat), Number(lng)) ? { lat: Number(lat), lng: Number(lng) } : null;
  const setPoint = (point: LatLng) => { setLat(point.lat.toFixed(6)); setLng(point.lng.toFixed(6)); setError(''); };

  /** Si se pega "lat, lng" (o un enlace de Google Maps) en cualquiera de los dos campos se reparten solos. */
  function handlePaste(text: string) {
    const parsed = parseLatLng(text);
    if (parsed && text.includes(',')) { setPoint(parsed); return true; }
    return false;
  }

  function locateMe() {
    if (!navigator.geolocation) return notify('Este navegador no permite obtener la ubicación', 'bad');
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      position => { setLocating(false); setPoint({ lat: position.coords.latitude, lng: position.coords.longitude }); notify('Ubicación actual marcada en el mapa'); },
      () => { setLocating(false); notify('No se pudo obtener la ubicación actual', 'bad'); },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const hasLat = lat.trim() !== ''; const hasLng = lng.trim() !== '';
    if (hasLat !== hasLng) return setError('Completa latitud y longitud, o deja ambas vacías.');
    if (hasLat && !typed) return setError('Las coordenadas no son válidas. La latitud va de −90 a 90 y la longitud de −180 a 180.');
    saveCustomerLocation(customer.id, {
      address: address.trim() || undefined, sector: sector.trim() || undefined, reference: reference.trim() || undefined,
      lat: typed?.lat, lng: typed?.lng,
    });
    notify('Ubicación guardada');
    onDone();
  }

  return <form className="location-layout" onSubmit={submit}>
    <div className="location-map">
      <MapPicker value={typed} onPick={setPoint} height={420} label="Mapa para elegir la ubicación" />
    </div>
    <Panel title={canCancel ? 'Modificar ubicación' : 'Registrar ubicación'} icon="mapPin">
      <div className="record-form">
        <label>Dirección<input value={address} onChange={event => setAddress(event.target.value)} placeholder="Calle principal y secundaria" /></label>
        <div className="form-grid">
          <label>Sector<input value={sector} onChange={event => setSector(event.target.value)} placeholder="Barrio o zona" /></label>
          <label>Ciudad<input value={customer.city} disabled title="Se cambia en Editar cliente" /></label>
        </div>
        <label>Referencia del domicilio<textarea rows={2} value={reference} onChange={event => setReference(event.target.value)} placeholder="Casa de dos pisos color verde, frente a la tienda" /></label>
        <div className="form-grid">
          <label>Latitud<input inputMode="decimal" value={lat} onChange={event => setLat(event.target.value)} placeholder="-0.922600"
            onPaste={event => { if (handlePaste(event.clipboardData.getData('text'))) event.preventDefault(); }} /></label>
          <label>Longitud<input inputMode="decimal" value={lng} onChange={event => setLng(event.target.value)} placeholder="-80.448600"
            onPaste={event => { if (handlePaste(event.clipboardData.getData('text'))) event.preventDefault(); }} /></label>
        </div>
        <p className="form-hint"><span>Haz clic en el mapa, escribe las coordenadas o pega "latitud, longitud" copiadas de Google Maps.</span></p>
        <div className="location-tools">
          <button type="button" className="btn btn-secondary btn-sm" onClick={locateMe} disabled={locating}><Icon name="crosshair" size={14} />{locating ? 'Buscando…' : 'Usar mi ubicación actual'}</button>
          {typed && <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setLat(''); setLng(''); }}>Quitar coordenadas</button>}
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <footer className="form-footer">
          {canCancel && <button type="button" className="btn btn-ghost" onClick={onDone}>Cancelar</button>}
          <button className="btn btn-primary"><Icon name="check" size={15} />Guardar ubicación</button>
        </footer>
      </div>
    </Panel>
  </form>;
}

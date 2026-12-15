import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Icon } from '@/components/Icon';
import { project, unproject, type LatLng } from '@/lib/geo';

const TILE = 256;
const MIN_ZOOM = 3;
const MAX_ZOOM = 19;
/** Centro por defecto cuando aún no hay coordenadas (zona de la demo, Manabí). */
const DEFAULT_CENTER: LatLng = { lat: -0.98, lng: -80.5 };

/**
 * Mapa ligero sin librerías: mosaicos de OpenStreetMap, arrastrar para mover,
 * rueda o botones para acercar y clic para colocar el marcador (si hay `onPick`).
 * Si no hay internet se ve la cuadrícula y el marcador igual funciona.
 */
export function MapPicker({ value, onPick, height = 320, label = 'Mapa de ubicación' }: {
  value: LatLng | null; onPick?: (point: LatLng) => void; height?: number; label?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  const [center, setCenter] = useState<LatLng>(value ?? DEFAULT_CENTER);
  const [zoom, setZoom] = useState(value ? 16 : 11);
  const drag = useRef<{ x: number; y: number; moved: boolean; origin: { x: number; y: number } } | null>(null);

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    // Listener nativo no pasivo: la rueda acerca el mapa sin desplazar la página.
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      setZoom(current => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, current + (event.deltaY < 0 ? 1 : -1))));
    };
    element.addEventListener('wheel', wheel, { passive: false });
    return () => { observer.disconnect(); element.removeEventListener('wheel', wheel); };
  }, []);

  // Si el punto cambia desde fuera (campos escritos a mano) se centra el mapa en él;
  // si cambió por un clic en el mapa, el mapa se queda quieto.
  const keyOf = (point: LatLng) => `${point.lat.toFixed(6)},${point.lng.toFixed(6)}`;
  const valueKey = value ? keyOf(value) : '';
  const picked = useRef('');
  useEffect(() => { if (value && valueKey !== picked.current) setCenter(value); }, [valueKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (point: LatLng) => { picked.current = keyOf(point); onPick?.(point); };

  const centerPx = project(center, zoom);
  const left = centerPx.x - width / 2;
  const top = centerPx.y - height / 2;
  const tileCount = 2 ** zoom;
  const tiles: { key: string; x: number; y: number; url: string }[] = [];
  for (let tx = Math.floor(left / TILE); tx <= Math.floor((left + width) / TILE); tx += 1) {
    for (let ty = Math.max(0, Math.floor(top / TILE)); ty <= Math.min(tileCount - 1, Math.floor((top + height) / TILE)); ty += 1) {
      const wrapped = ((tx % tileCount) + tileCount) % tileCount;
      tiles.push({ key: `${zoom}-${tx}-${ty}`, x: tx * TILE - left, y: ty * TILE - top, url: `https://tile.openstreetmap.org/${zoom}/${wrapped}/${ty}.png` });
    }
  }
  const marker = value ? project(value, zoom) : null;

  const changeZoom = (delta: number) => setZoom(current => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, current + delta)));
  const pan = (dx: number, dy: number) => setCenter(unproject(centerPx.x + dx, centerPx.y + dy, zoom));

  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest('button, a')) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, moved: false, origin: centerPx };
  }
  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    const current = drag.current;
    if (!current) return;
    const dx = event.clientX - current.x; const dy = event.clientY - current.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) current.moved = true;
    if (current.moved) setCenter(unproject(current.origin.x - dx, current.origin.y - dy, zoom));
  }
  function pointerUp(event: PointerEvent<HTMLDivElement>) {
    const current = drag.current;
    drag.current = null;
    if (!current || current.moved || !onPick || !box.current) return;
    const rect = box.current.getBoundingClientRect();
    const point = unproject(left + event.clientX - rect.left, top + event.clientY - rect.top, zoom);
    pick({ lat: +point.lat.toFixed(6), lng: +point.lng.toFixed(6) });
  }
  function keyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = 80;
    const actions: Record<string, () => void> = {
      ArrowLeft: () => pan(-step, 0), ArrowRight: () => pan(step, 0), ArrowUp: () => pan(0, -step), ArrowDown: () => pan(0, step),
      '+': () => changeZoom(1), '=': () => changeZoom(1), '-': () => changeZoom(-1),
      Enter: () => pick({ lat: +center.lat.toFixed(6), lng: +center.lng.toFixed(6) }),
    };
    if (actions[event.key]) { event.preventDefault(); actions[event.key](); }
  }

  return <div ref={box} className={`map${onPick ? ' pickable' : ''}`} style={{ height }} tabIndex={0} role="application"
    aria-label={`${label}. Flechas para mover, + y − para acercar${onPick ? ', Enter para marcar el centro' : ''}.`}
    onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={() => { drag.current = null; }}
    onKeyDown={keyDown}>
    <div className="map-tiles" aria-hidden="true">
      {tiles.map(tile => <img key={tile.key} src={tile.url} alt="" draggable={false} loading="lazy" style={{ transform: `translate(${tile.x}px, ${tile.y}px)` }}
        onError={event => { event.currentTarget.style.visibility = 'hidden'; }} />)}
    </div>
    {marker && <span className="map-marker" style={{ transform: `translate(${marker.x - left}px, ${marker.y - top}px)` }} aria-hidden="true"><Icon name="mapPin" size={30} /></span>}
    <div className="map-controls">
      <button type="button" className="map-button" onClick={() => changeZoom(1)} aria-label="Acercar"><Icon name="plus" size={16} /></button>
      <button type="button" className="map-button" onClick={() => changeZoom(-1)} aria-label="Alejar"><Icon name="minus" size={16} /></button>
      {value && <button type="button" className="map-button" onClick={() => { setCenter(value); setZoom(17); }} aria-label="Centrar en el marcador" title="Centrar en el marcador"><Icon name="crosshair" size={16} /></button>}
    </div>
    {onPick && <span className="map-hint">{value ? 'Haz clic en el mapa para mover el marcador' : 'Haz clic en el mapa para marcar la ubicación'}</span>}
    <span className="map-attribution">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a></span>
  </div>;
}

/**
 * Utilidades geográficas. Base para la futura planificación de rutas de
 * instalación y soporte (ordenar visitas por cercanía, agrupar por sector).
 */
export interface LatLng { lat: number; lng: number }

export const isValidLatLng = (lat: number, lng: number) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

/** Interpreta texto pegado de Google Maps: "-0.9226, -80.4486" o una URL con "@lat,lng" o "q=lat,lng". */
export function parseLatLng(text: string): LatLng | null {
  const match = text.match(/(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)/);
  if (!match) return null;
  const lat = Number(match[1]); const lng = Number(match[2]);
  return isValidLatLng(lat, lng) ? { lat, lng } : null;
}

export const formatLatLng = ({ lat, lng }: LatLng) => `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
export const googleMapsUrl = ({ lat, lng }: LatLng) => `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
export const directionsUrl = ({ lat, lng }: LatLng) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;

/** Distancia en km entre dos puntos (fórmula de Haversine). */
export function distanceKm(a: LatLng, b: LatLng) {
  const rad = (value: number) => value * Math.PI / 180;
  const dLat = rad(b.lat - a.lat); const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

// Proyección Web Mercator usada por los mosaicos del mapa (256 px por mosaico).
const TILE = 256;
export function project({ lat, lng }: LatLng, zoom: number) {
  const scale = TILE * 2 ** zoom;
  const sin = Math.sin(lat * Math.PI / 180);
  return { x: (lng + 180) / 360 * scale, y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale };
}
export function unproject(x: number, y: number, zoom: number): LatLng {
  const scale = TILE * 2 ** zoom;
  const lng = x / scale * 360 - 180;
  const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * y / scale))) * 180 / Math.PI;
  return { lat, lng };
}

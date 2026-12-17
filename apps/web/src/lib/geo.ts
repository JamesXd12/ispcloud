export interface LatLng { lat: number; lng: number }

const isValidLatLng = (lat: number, lng: number) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

/** Interpreta texto pegado de Google Maps: "-0.9226, -80.4486" o una URL con "@lat,lng" o "q=lat,lng". */
export function parseLatLng(text: string): LatLng | null {
  const match = text.match(/(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)/);
  if (!match) return null;
  const lat = Number(match[1]); const lng = Number(match[2]);
  return isValidLatLng(lat, lng) ? { lat, lng } : null;
}

export const formatLatLng = ({ lat, lng }: LatLng) => `${Number(lat.toFixed(6))}, ${Number(lng.toFixed(6))}`;
export const directionsUrl = ({ lat, lng }: LatLng) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;

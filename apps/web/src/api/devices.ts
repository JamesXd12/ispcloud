/** Acceso a `/api/devices`. */
import { apiRequest } from '@/api/client';
import type { Device, DeviceInput, DeviceKind } from '@/types';

export const devicesApi = {
  list: (filters: { kind?: DeviceKind; q?: string } = {}) => apiRequest<Device[]>('/api/devices', { query: filters }),
  get: (id: string) => apiRequest<Device>(`/api/devices/${encodeURIComponent(id)}`),
  create: (input: DeviceInput) => apiRequest<Device>('/api/devices', { method: 'POST', body: input }),
  update: (id: string, input: DeviceInput) => apiRequest<Device>(`/api/devices/${encodeURIComponent(id)}`, { method: 'PUT', body: input }),
  remove: (id: string) => apiRequest<void>(`/api/devices/${encodeURIComponent(id)}`, { method: 'DELETE' }),
};

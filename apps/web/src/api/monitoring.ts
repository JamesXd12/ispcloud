/** Acceso a `/api/monitoring/*` y `/api/events`. Los datos los produce el proceso de monitoreo del backend. */
import { apiRequest } from '@/api/client';
import { useApi } from '@/api/useApi';
import type { DeviceMonitoring, DeviceStateSummary, EventType, MonitoringOverview, MonitorStatus, NetworkEvent } from '@/types';

/** Cada cuánto se refrescan las vistas en vivo. El motor chequea cada ~30 s. */
export const LIVE_REFRESH_MS = 15_000;

export const monitoringApi = {
  status: () => apiRequest<MonitorStatus>('/api/monitoring/status'),
  overview: () => apiRequest<MonitoringOverview>('/api/monitoring/overview'),
  states: () => apiRequest<DeviceStateSummary[]>('/api/monitoring/states'),
  device: (id: string, hours = 24) => apiRequest<DeviceMonitoring>(`/api/monitoring/devices/${encodeURIComponent(id)}`, { query: { hours: String(hours) } }),
};

export const eventsApi = {
  list: (filters: { limit?: number; beforeId?: number; deviceId?: string; types?: EventType[] } = {}) => {
    const params = new URLSearchParams();
    if (filters.limit) params.set('limit', String(filters.limit));
    if (filters.beforeId) params.set('beforeId', String(filters.beforeId));
    if (filters.deviceId) params.set('deviceId', filters.deviceId);
    filters.types?.forEach(type => params.append('type', type));
    const search = params.toString();
    return apiRequest<NetworkEvent[]>(`/api/events${search ? `?${search}` : ''}`);
  },
};

/** Estado del proceso de monitoreo, refrescado periódicamente. */
export function useMonitorStatus() {
  return useApi(() => monitoringApi.status(), [], { refreshMs: 30_000 });
}

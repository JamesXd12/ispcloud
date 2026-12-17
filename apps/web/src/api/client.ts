/**
 * Cliente HTTP del backend de ISP Cloud. Todas las llamadas a la API pasan por aquí.
 * En desarrollo Vite reenvía `/api` al backend; en producción se puede fijar `VITE_API_URL`.
 */
const API_BASE = import.meta.env.VITE_API_URL?.replace(/\/$/, '') ?? '';
const LOCAL_DEMO_MODE = import.meta.env.MODE === 'development' && import.meta.env.VITE_USE_BACKEND !== 'true';
const LOCAL_DEVICES_KEY = 'isp-cloud-local-devices-v1';

/** Error de la API con mensaje legible y, si aplica, errores por campo. */
export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly fields: Record<string, string> = {}) {
    super(message);
    this.name = 'ApiError';
  }

  /** `true` si el servidor no respondió (apagado, sin red o el proxy no lo alcanza). */
  get unreachable() { return this.status === 0 || this.status === 502 || this.status === 503 || this.status === 504; }
}

export const UNREACHABLE_MESSAGE = 'No se pudo conectar con el servidor de ISP Cloud.';

/** Se emite en `window` cuando la API responde 401: la sesión venció o se cerró en otro lado. */
export const SESSION_EXPIRED_EVENT = 'isp:session-expired';

/**
 * Empresa con la que entró esta pestaña. Viaja en cada petición: si otra pestaña entró con
 * otra empresa (la cookie es compartida), la API la rechaza en vez de mezclar datos.
 */
let sessionTenant: string | null = null;
export const getSessionTenant = () => sessionTenant;
export const setSessionTenant = (tenantId: string | null) => { sessionTenant = tenantId; };

export async function apiRequest<T>(path: string, options: { method?: string; body?: unknown; query?: Record<string, string | undefined>; tenantId?: string | null } = {}): Promise<T> {
  if (LOCAL_DEMO_MODE) return localRequest<T>(path, options);
  const params = new URLSearchParams();
  Object.entries(options.query ?? {}).forEach(([key, value]) => { if (value) params.set(key, value); });
  const search = params.toString();
  const url = `${API_BASE}${path}${search ? `?${search}` : ''}`;
  const tenantId = options.tenantId ?? sessionTenant;
  let response: Response;
  try {
    response = await fetch(url, {
      method: options.method ?? 'GET',
      // La cookie de sesión también viaja si la API está en otro origen (VITE_API_URL).
      credentials: 'include',
      headers: { ...(options.body !== undefined && { 'Content-Type': 'application/json' }), ...(tenantId && { 'X-Tenant-Id': tenantId }) },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError(UNREACHABLE_MESSAGE, 0);
  }
  if (response.status === 204) return undefined as T;
  const payload = await response.json().catch(() => null) as { detail?: unknown; fields?: Record<string, string> } | null;
  if (!response.ok) {
    // Un 401 al iniciar sesión es "contraseña incorrecta", no una sesión vencida.
    if (response.status === 401 && path !== '/api/auth/login' && typeof window !== 'undefined') window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
    const unreachable = response.status >= 502 && response.status <= 504;
    const detail = unreachable ? UNREACHABLE_MESSAGE : typeof payload?.detail === 'string' ? payload.detail : `Error del servidor (${response.status}).`;
    throw new ApiError(detail, response.status, payload?.fields ?? {});
  }
  return payload as T;
}

/** API mínima guardada en el navegador para poder usar el panel sin FastAPI ni base de datos. */
async function localRequest<T>(path: string, options: { method?: string; body?: unknown; query?: Record<string, string | undefined> }): Promise<T> {
  const method = options.method ?? 'GET';
  const pathname = path.split('?')[0];
  const body = options.body as Record<string, unknown> | undefined;
  const readDevices = (): import('@/types').Device[] => {
    try { return JSON.parse(localStorage.getItem(LOCAL_DEVICES_KEY) ?? '[]') as import('@/types').Device[]; }
    catch { return []; }
  };
  const writeDevices = (devices: import('@/types').Device[]) => localStorage.setItem(LOCAL_DEVICES_KEY, JSON.stringify(devices));
  const result = (value: unknown) => value as T;
  const now = () => new Date().toISOString();
  const localUser = {
    id: 'local-admin', name: 'Administrador local', email: 'local@isp-cloud.test', role: 'admin' as const,
    active: true, lastLoginAt: null, createdAt: now(),
  };

  if (pathname === '/api/auth/setup') return result({ setupRequired: false });
  if (pathname === '/api/auth/me' || pathname === '/api/auth/login') return result(localUser);
  if (pathname === '/api/auth/logout' || pathname === '/api/auth/password') return result(undefined);

  if (pathname === '/api/devices') {
    const devices = readDevices();
    if (method === 'GET') {
      const kind = options.query?.kind;
      const query = (options.query?.q ?? '').trim().toLocaleLowerCase();
      return result(devices.filter(device => (!kind || device.kind === kind)
        && (!query || [device.name, device.ipAddress, device.macAddress, device.serialNumber, device.brand, device.model, device.location].some(value => value?.toLocaleLowerCase().includes(query)))));
    }
    if (method === 'POST') {
      const input = body as unknown as import('@/types').DeviceInput;
      if (input.ipAddress && devices.some(device => device.ipAddress === input.ipAddress)) throw new ApiError('Ya existe un dispositivo con esa IP.', 409, { ipAddress: 'Esta IP ya está registrada.' });
      const device = { ...input, id: `dev-${crypto.randomUUID()}`, createdAt: now(), updatedAt: now() };
      writeDevices([...devices, device]);
      return result(device);
    }
  }

  const deviceMatch = pathname.match(/^\/api\/devices\/([^/]+)$/);
  if (deviceMatch) {
    const id = decodeURIComponent(deviceMatch[1]);
    const devices = readDevices();
    const index = devices.findIndex(device => device.id === id);
    if (index < 0) throw new ApiError('No se encontró el dispositivo.', 404);
    if (method === 'GET') return result(devices[index]);
    if (method === 'PUT') {
      const input = body as unknown as import('@/types').DeviceInput;
      if (input.ipAddress && devices.some((device, row) => row !== index && device.ipAddress === input.ipAddress)) throw new ApiError('Ya existe un dispositivo con esa IP.', 409, { ipAddress: 'Esta IP ya está registrada.' });
      const updated = { ...input, id, createdAt: devices[index].createdAt, updatedAt: now() };
      devices[index] = updated;
      writeDevices(devices);
      return result(updated);
    }
    if (method === 'DELETE') {
      writeDevices(devices.filter(device => device.id !== id).map(device => device.parentId === id ? { ...device, parentId: null } : device));
      return result(undefined);
    }
  }

  if (pathname === '/api/monitoring/status') return result({ running: false, lastCycleAt: null, startedAt: null, intervalSeconds: null, devicesChecked: 0, cycleDurationMs: null, probeMethod: null, lastError: null });
  if (pathname === '/api/monitoring/overview') {
    const monitored = readDevices().filter(device => device.monitoringEnabled && device.ipAddress && device.status !== 'inactivo').length;
    return result({ overall: 'unknown', monitored, online: 0, degraded: 0, offline: 0, unknown: monitored, availability24h: null, avgLatencyMs: null, avgLossPct: null, alerts: [], recentEvents: [] });
  }
  if (pathname === '/api/monitoring/states' || pathname === '/api/events') return result([]);
  const monitoringDevice = pathname.match(/^\/api\/monitoring\/devices\/([^/]+)$/);
  if (monitoringDevice) {
    const device = readDevices().find(item => item.id === decodeURIComponent(monitoringDevice[1]));
    return result({ deviceId: monitoringDevice[1], monitored: false, state: 'unknown', since: null, upSince: null, lastCheckAt: null,
      latencyMs: null, lossPct: null, lastRttMinMs: null, lastRttMaxMs: null, lastError: null, availability24h: null,
      availability7d: null, latencyWarnMs: 150, lossWarnPct: 20, series: [], incidents: [] });
  }

  throw new ApiError('Esta función necesita conectar el backend.', 501);
}

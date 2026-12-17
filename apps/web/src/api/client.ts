/**
 * Cliente HTTP de ISP Cloud. Todas las llamadas a la API pasan por aquí.
 * En desarrollo Vite reenvía `/api` al Worker local; en producción se puede fijar `VITE_API_URL`.
 */
const API_BASE = import.meta.env.VITE_API_URL?.replace(/\/$/, '') ?? '';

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

/**
 * Sesión del usuario en el frontend.
 *
 * La autorización real la aplica el backend en cada petición; aquí solo se decide qué
 * mostrar (ocultar botones que el rol no puede usar) y se lleva al inicio de sesión
 * cuando la sesión vence.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { authApi } from '@/api/auth';
import { ApiError, SESSION_EXPIRED_EVENT, setSessionTenant } from '@/api/client';
import { clearCloudData, flushCloudData, setCurrentUser } from '@/lib/repository';
import { LOCAL_DEMO_MODE } from '@/lib/runtime';
import type { AuthUser, Role } from '@/types';

export const ROLE_LEVEL: Record<Role, number> = { lectura: 1, operador: 2, admin: 3 };

type AuthStatus = 'loading' | 'anonymous' | 'authenticated' | 'unreachable';

interface AuthContextValue {
  status: AuthStatus;
  user: AuthUser | null;
  /** `true` si el usuario tiene al menos ese rol. */
  can: (minimum: Role) => boolean;
  login: (email: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  /** Vuelve a consultar la sesión (p. ej. tras "Reintentar" con el servidor caído). */
  refresh: () => Promise<void>;
  /** Actualiza los datos del usuario actual tras editarlos. */
  setUser: (user: AuthUser) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const LOCAL_USER: AuthUser = { id: 'local-admin', name: 'Administrador local', email: 'local@isp-cloud.test', role: 'admin', active: true, lastLoginAt: null, createdAt: new Date().toISOString() };

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>(LOCAL_DEMO_MODE ? 'authenticated' : 'loading');
  const [user, setUserState] = useState<AuthUser | null>(LOCAL_DEMO_MODE ? LOCAL_USER : null);

  useEffect(() => { if (user && !LOCAL_DEMO_MODE) setCurrentUser(user.name, user.role !== 'lectura'); }, [user]);

  /** Fija la empresa antes de cualquier otra petición. */
  const startSession = useCallback((signedIn: AuthUser) => {
    setSessionTenant(signedIn.company?.id ?? null);
    setUserState(signedIn);
    setStatus('authenticated');
  }, []);

  /** Al salir no queda en memoria nada de la empresa anterior. */
  const endSession = useCallback((next: AuthStatus) => {
    setSessionTenant(null);
    clearCloudData();
    setUserState(null);
    setStatus(next);
  }, []);

  const refresh = useCallback(async () => {
    if (LOCAL_DEMO_MODE) { setUserState(LOCAL_USER); setStatus('authenticated'); return; }
    setStatus('loading');
    setSessionTenant(null);
    try {
      startSession(await authApi.me());
    } catch (caught) {
      endSession(caught instanceof ApiError && caught.status === 401 ? 'anonymous' : 'unreachable');
    }
  }, [startSession, endSession]);

  useEffect(() => { if (!LOCAL_DEMO_MODE) void refresh(); }, [refresh]);

  useEffect(() => {
    const expired = () => endSession('anonymous');
    window.addEventListener(SESSION_EXPIRED_EVENT, expired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, expired);
  }, [endSession]);

  const login = useCallback(async (email: string, password: string) => {
    if (LOCAL_DEMO_MODE) { setUserState(LOCAL_USER); setStatus('authenticated'); return LOCAL_USER; }
    const signedIn = await authApi.login(email, password);
    startSession(signedIn);
    return signedIn;
  }, [startSession]);

  const logout = useCallback(async () => {
    if (LOCAL_DEMO_MODE) return;
    await flushCloudData();
    try { await authApi.logout(); } finally { endSession('anonymous'); }
  }, [endSession]);

  const value = useMemo<AuthContextValue>(() => ({
    status, user, login, logout, refresh,
    can: minimum => user !== null && ROLE_LEVEL[user.role] >= ROLE_LEVEL[minimum],
    setUser: setUserState,
  }), [status, user, login, logout, refresh]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth debe usarse dentro de <AuthProvider>.');
  return context;
}

/** Solo acepta rutas internas del panel como destino tras iniciar sesión (evita redirecciones abiertas). */
export function safeNext(next: string | null) {
  return next && next.startsWith('/admin') && !next.startsWith('//') ? next : '/admin';
}

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { apiRequest } from '@/api/client';
import { hydrateCloudData, refreshCloudData, type CloudSnapshot } from '@/lib/repository';
import { useAuth } from '@/lib/auth';
import { Icon } from '@/components/Icon';

/** Cada cuánto se buscan cambios de otras personas con la pestaña visible. */
const REFRESH_MS = 60_000;

export function CloudDataGate({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const [state, setState] = useState<'loading' | 'ready' | 'error'>(import.meta.env.PROD ? 'loading' : 'ready');

  const load = useCallback(async () => {
    setState('loading');
    try {
      hydrateCloudData(await apiRequest<CloudSnapshot>('/api/app-data'));
      setState('ready');
    } catch {
      setState('error');
    }
  }, []);

  useEffect(() => {
    if (import.meta.env.PROD && status === 'authenticated') void load();
  }, [load, status]);

  useEffect(() => {
    if (!import.meta.env.PROD || state !== 'ready' || status !== 'authenticated') return;
    const refresh = () => { if (document.visibilityState === 'visible') refreshCloudData(); };
    const timer = window.setInterval(refresh, REFRESH_MS);
    document.addEventListener('visibilitychange', refresh);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, [state, status]);

  if (!import.meta.env.PROD) return <>{children}</>;
  if (state === 'loading') return <div className="auth-page"><p className="muted" role="status">Cargando los datos de tu empresa…</p></div>;
  if (state === 'error') return <div className="auth-page"><div className="auth-card">
    <h1>No se pudieron cargar tus datos</h1>
    <p className="muted">No se pudo conectar con la base de datos. Tus cambios no se perderán hasta que vuelvas a cargar los datos.</p>
    <button className="btn btn-secondary" onClick={() => void load()}><Icon name="refresh" size={15} />Reintentar</button>
  </div></div>;
  return <>{children}</>;
}

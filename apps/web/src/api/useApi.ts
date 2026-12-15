import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '@/api/client';

/**
 * Carga un recurso de la API con estados de carga y error, y `reload` para refrescar.
 * `deps` controla cuándo se vuelve a pedir (p. ej. filtros o id).
 * Con `refreshMs` se vuelve a pedir periódicamente mientras la pestaña está visible
 * (vistas en vivo); los refrescos no muestran "cargando" ni borran los datos anteriores.
 */
export function useApi<T>(load: () => Promise<T>, deps: unknown[], options: { refreshMs?: number } = {}) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(true);
  const loadRef = useRef(load);
  loadRef.current = load;
  const requestId = useRef(0);

  const reload = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    try {
      const result = await loadRef.current();
      if (id === requestId.current) { setData(result); setError(null); }
    } catch (caught) {
      if (id === requestId.current) setError(caught instanceof ApiError ? caught : new ApiError(String(caught), 0));
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => { void reload(); }, deps); // eslint-disable-line react-hooks/exhaustive-deps

  const { refreshMs } = options;
  useEffect(() => {
    if (!refreshMs) return;
    const tick = () => { if (document.visibilityState === 'visible') void reload(); };
    const timer = window.setInterval(tick, refreshMs);
    document.addEventListener('visibilitychange', tick);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', tick); };
  }, [refreshMs, reload]);

  return { data, error, loading, reload };
}

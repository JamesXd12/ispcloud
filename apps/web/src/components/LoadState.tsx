import type { ApiError } from '@/api/client';
import { ApiErrorState } from '@/components/ApiErrorState';

/** Mientras no hay datos: "cargando" o el error con "Reintentar". */
export function LoadState({ error, onRetry }: { error: ApiError | null; onRetry: () => void }) {
  return error ? <ApiErrorState error={error} onRetry={onRetry} /> : <p className="loading" role="status">Cargando…</p>;
}

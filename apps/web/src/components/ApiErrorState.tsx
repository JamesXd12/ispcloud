import type { ApiError } from '@/api/client';
import { Icon } from '@/components/Icon';
import { EmptyState } from '@/components/ui';

/** Estado de error de una carga desde la API, con instrucción cuando el servidor no está en marcha. */
export function ApiErrorState({ error, onRetry }: { error: ApiError; onRetry: () => void }) {
  return <EmptyState icon="alert" title={error.unreachable ? 'El servidor de ISP Cloud no responde' : 'No se pudieron cargar los datos'}
    text={error.unreachable ? 'Inicia el backend (carpeta backend/) y vuelve a intentar. Ver backend/README.md.' : error.message}
    action={<button className="btn btn-secondary btn-sm" onClick={onRetry}><Icon name="refresh" size={14} />Reintentar</button>} />;
}

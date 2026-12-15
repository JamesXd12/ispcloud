/**
 * Punto único de acceso a la red. Mientras no exista backend se usa
 * `disconnectedGateway`, que no inventa estados. Cuando exista, se crea un
 * gateway que llame a la API y se selecciona aquí según configuración.
 */
import { useEffect, useState } from 'react';
import { disconnectedGateway } from '@/integrations/disconnectedGateway';
import type { ConnectionStatus, NetworkGateway } from '@/integrations/types';
import type { Service } from '@/types';

export const network: NetworkGateway = disconnectedGateway;

/** `true` solo cuando hay un backend de red real detrás de `network`. */
export const isNetworkConnected = (): boolean => network.mode === 'api';

/** Consulta el estado de conexión de un servicio; vuelve a consultar cuando cambia `refreshKey`. */
export function useConnectionStatus(service: Service | undefined, refreshKey: unknown = 0) {
  const [status, setStatus] = useState<ConnectionStatus | null>(null);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!service) { setStatus(null); return; }
    let cancelled = false;
    setLoading(true);
    network.getConnectionStatus(service)
      .then(result => { if (!cancelled) setStatus(result); })
      .catch(() => { if (!cancelled) setStatus({ state: 'desconocido', checkedAt: '', source: 'sin_integracion' }); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [service, refreshKey]);
  return { status, loading };
}

export type { ConnectionStatus, LinkState } from '@/integrations/types';

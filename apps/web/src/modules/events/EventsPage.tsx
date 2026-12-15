import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ApiError } from '@/api/client';
import { LIVE_REFRESH_MS, eventsApi } from '@/api/monitoring';
import { useApi } from '@/api/useApi';
import { ApiErrorState } from '@/components/ApiErrorState';
import { EventList } from '@/components/monitoring';
import { PageHeader, Panel, Segmented, type SegmentOption } from '@/components/ui';
import type { EventType, NetworkEvent } from '@/types';

type Filter = 'todos' | 'caidas' | 'rendimiento' | 'sistema';

const FILTER_TYPES: Record<Filter, EventType[] | undefined> = {
  todos: undefined,
  caidas: ['device_down', 'device_up'],
  rendimiento: ['high_latency', 'packet_loss', 'performance_recovered'],
  sistema: ['device_registered', 'monitor_error', 'integration_error'],
};

const PAGE_SIZE = 50;

/**
 * Historial de eventos de la red, del más reciente al más antiguo. La primera página
 * se refresca sola; "Cargar más" pide páginas anteriores por id.
 */
export default function EventsPage() {
  const [params, setParams] = useSearchParams();
  const filter = (params.get('filtro') as Filter | null) ?? 'todos';
  const [older, setOlder] = useState<NetworkEvent[]>([]);
  const [exhausted, setExhausted] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);
  const types = FILTER_TYPES[filter];
  const { data: latest, error, loading, reload } = useApi(() => eventsApi.list({ limit: PAGE_SIZE, types }), [filter], { refreshMs: LIVE_REFRESH_MS });
  useEffect(() => { setOlder([]); setExhausted(false); setMoreError(null); }, [filter]);

  // La primera página se refresca; las anteriores se agregan sin duplicar.
  const latestIds = new Set((latest ?? []).map(event => event.id));
  const events = [...(latest ?? []), ...older.filter(event => !latestIds.has(event.id))];

  async function loadMore() {
    const last = events[events.length - 1];
    if (!last) return;
    setLoadingMore(true); setMoreError(null);
    try {
      const page = await eventsApi.list({ limit: PAGE_SIZE, beforeId: last.id, types });
      setOlder(current => [...current, ...page]);
      if (page.length < PAGE_SIZE) setExhausted(true);
    } catch (caught) {
      setMoreError(caught instanceof ApiError ? caught.message : 'No se pudieron cargar más eventos.');
    } finally {
      setLoadingMore(false);
    }
  }

  const options: SegmentOption<Filter>[] = [
    { value: 'todos', label: 'Todos' }, { value: 'caidas', label: 'Caídas y recuperaciones' },
    { value: 'rendimiento', label: 'Rendimiento' }, { value: 'sistema', label: 'Sistema' },
  ];
  const canLoadMore = !exhausted && (latest?.length ?? 0) >= PAGE_SIZE;

  return <>
    <PageHeader title="Eventos" note="Historial de caídas, recuperaciones, degradaciones y avisos del sistema. Se actualiza solo." />
    <div className="toolbar">
      <Segmented label="Tipo de evento" value={filter} options={options}
        onChange={value => setParams(value === 'todos' ? {} : { filtro: value }, { replace: true })} />
    </div>
    {error && !latest ? <ApiErrorState error={error} onRetry={reload} />
      : loading && !latest ? <p className="muted small" role="status">Cargando eventos…</p>
      : <Panel>
        <EventList events={events} empty={filter === 'todos' ? 'Aún no hay eventos registrados.' : 'No hay eventos de este tipo.'} />
        {moreError && <p className="form-error">{moreError}</p>}
        {canLoadMore && <div className="load-more">
          <button className="btn btn-secondary btn-sm" onClick={() => void loadMore()} disabled={loadingMore}>{loadingMore ? 'Cargando…' : 'Cargar eventos anteriores'}</button>
        </div>}
      </Panel>}
  </>;
}

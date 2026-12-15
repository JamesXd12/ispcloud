import { useEffect, useState } from 'react';
import { ApiError } from '@/api/client';
import { LIVE_REFRESH_MS } from '@/api/monitoring';
import { notificationsApi } from '@/api/notifications';
import { useApi } from '@/api/useApi';
import { ApiErrorState } from '@/components/ApiErrorState';
import { Icon } from '@/components/Icon';
import { notify } from '@/components/Toast';
import { Badge, DataTable, Segmented, type SegmentOption } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { formatDuration, formatPhone, formatUtc } from '@/lib/format';
import { eventType, messageStatus } from '@/lib/labels';
import type { MessageStatus, NotificationMessage } from '@/types';

type Filter = 'todos' | MessageStatus;
const FILTERS: SegmentOption<Filter>[] = [
  { value: 'todos', label: 'Todos' }, { value: 'failed', label: 'Fallidos', tone: 'bad' },
  { value: 'skipped', label: 'Omitidos' }, { value: 'pending', label: 'En cola' },
];
const PAGE_SIZE = 50;

const retryIn = (iso: string) => {
  const seconds = (new Date(iso).getTime() - Date.now()) / 1000;
  return seconds > 5 ? `Nuevo intento en ${formatDuration(seconds)}` : 'Nuevo intento en segundos';
};

/** Historial de envíos: estado según WhatsApp, intentos, motivo de fallo u omisión, y reintento manual. */
export function MessageHistory({ onChange }: { onChange: () => void }) {
  const [filter, setFilter] = useState<Filter>('todos');
  const [older, setOlder] = useState<NotificationMessage[]>([]);
  const [exhausted, setExhausted] = useState(false);
  const status = filter === 'todos' ? undefined : filter;
  const canRetry = useAuth().can('operador');
  const { data: latest, error, loading, reload } = useApi(() => notificationsApi.messages({ limit: PAGE_SIZE, status }), [filter], { refreshMs: LIVE_REFRESH_MS });
  useEffect(() => { setOlder([]); setExhausted(false); }, [filter]);

  const latestIds = new Set((latest ?? []).map(message => message.id));
  const messages = [...(latest ?? []), ...older.filter(message => !latestIds.has(message.id))];

  async function loadMore() {
    const last = messages[messages.length - 1];
    if (!last) return;
    try {
      const page = await notificationsApi.messages({ limit: PAGE_SIZE, beforeId: last.id, status });
      setOlder(current => [...current, ...page]);
      if (page.length < PAGE_SIZE) setExhausted(true);
    } catch (caught) {
      notify(caught instanceof ApiError ? caught.message : 'No se pudieron cargar más mensajes.', 'bad');
    }
  }

  async function retry(message: { id: string }) {
    try {
      await notificationsApi.retry(Number(message.id));
      notify('Aviso puesto en cola: el notificador lo enviará en segundos');
      void reload(); onChange();
    } catch (caught) {
      notify(caught instanceof ApiError ? caught.message : 'No se pudo reintentar.', 'bad');
    }
  }

  if (error && !latest) return <ApiErrorState error={error} onRetry={reload} />;
  if (loading && !latest) return <p className="muted small" role="status">Cargando historial…</p>;

  return <>
    <div className="toolbar"><Segmented label="Estado" value={filter} options={FILTERS} onChange={setFilter} /></div>
    <DataTable pageSize={25} emptyMessage={filter === 'todos' ? 'Aún no se ha enviado ningún aviso.' : 'No hay mensajes con este estado.'}
      rows={messages.map(message => ({ ...message, id: String(message.id) }))}
      columns={[
        { header: 'Fecha', render: row => <span className="nowrap small">{formatUtc(row.createdAt)}</span> },
        { header: 'Destinatario', render: row => <div className="cell-stack"><strong>{row.recipientName}</strong><span className="mono muted nowrap">{formatPhone(row.phone)}</span></div> },
        { header: 'Aviso', render: row => <div className="cell-stack"><span>{row.eventType ? eventType[row.eventType].label : 'Mensaje de prueba'}</span><span className="mono muted small">{row.templateName} · {row.language}</span></div> },
        { header: 'Estado', render: row => <div className="cell-stack">
          <Badge tone={messageStatus[row.status].tone}>{messageStatus[row.status].label}</Badge>
          {row.attempts > 1 && <span className="muted small">{row.attempts} intentos</span>}
        </div> },
        { header: 'Detalle', className: 'message-detail', render: row => row.status === 'pending' && row.nextAttemptAt && row.attempts > 0
          ? <span className="small">{retryIn(row.nextAttemptAt)}. {row.error}</span>
          : row.error ? <span className="small">{row.error}</span> : row.parameters.length ? <span className="muted small">{row.parameters.join(' · ')}</span> : null },
        { header: '', render: row => canRetry && row.status === 'failed' && row.eventId !== null
          ? <button className="btn btn-ghost btn-sm" onClick={() => void retry(row)}><Icon name="refresh" size={14} />Reintentar</button> : null },
      ]} />
    {!exhausted && (latest?.length ?? 0) >= PAGE_SIZE && <div className="load-more">
      <button className="btn btn-secondary btn-sm" onClick={() => void loadMore()}>Cargar mensajes anteriores</button>
    </div>}
  </>;
}

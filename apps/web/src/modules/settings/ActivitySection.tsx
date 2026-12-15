import { useEffect, useState } from 'react';
import { auditApi } from '@/api/auth';
import { ApiError } from '@/api/client';
import { useApi } from '@/api/useApi';
import { ApiErrorState } from '@/components/ApiErrorState';
import { Icon } from '@/components/Icon';
import { notify } from '@/components/Toast';
import { Badge, DataTable, Segmented, type SegmentOption } from '@/components/ui';
import { formatUtc } from '@/lib/format';
import { auditGroups, auditTone } from '@/lib/labels';
import type { AuditEntry } from '@/types';

const PAGE_SIZE = 100;
const FILTERS: SegmentOption<string>[] = [{ value: '', label: 'Todo' }, ...auditGroups.map(group => ({ value: group.prefix, label: group.label }))];

/** Registro de actividad: quién hizo qué y cuándo (solo administradores). No se puede editar ni borrar desde el panel. */
export function ActivitySection() {
  const [action, setAction] = useState('');
  const [older, setOlder] = useState<AuditEntry[]>([]);
  const [exhausted, setExhausted] = useState(false);
  const { data: latest, error, loading, reload } = useApi(() => auditApi.list({ limit: PAGE_SIZE, action: action || undefined }), [action]);
  useEffect(() => { setOlder([]); setExhausted(false); }, [action]);
  const entries = [...(latest ?? []), ...older];

  async function loadMore() {
    const last = entries[entries.length - 1];
    if (!last) return;
    try {
      const page = await auditApi.list({ limit: PAGE_SIZE, beforeId: last.id, action: action || undefined });
      setOlder(current => [...current, ...page]);
      if (page.length < PAGE_SIZE) setExhausted(true);
    } catch (caught) {
      notify(caught instanceof ApiError ? caught.message : 'No se pudo cargar más actividad.', 'bad');
    }
  }

  if (error && !latest) return <ApiErrorState error={error} onRetry={reload} />;
  if (loading && !latest) return <p className="muted small" role="status">Cargando actividad…</p>;

  return <>
    <div className="toolbar">
      <Segmented label="Tipo de actividad" value={action} options={FILTERS} onChange={setAction} />
      <button className="btn btn-ghost btn-sm" onClick={() => void reload()}><Icon name="refresh" size={14} />Actualizar</button>
    </div>
    <DataTable pageSize={50} emptyMessage="No hay actividad registrada de este tipo."
      rows={entries.map(entry => ({ ...entry, id: String(entry.id) }))}
      columns={[
        { header: 'Fecha', render: row => <span className="nowrap small">{formatUtc(row.createdAt)}</span> },
        { header: 'Usuario', render: row => <span className="nowrap">{row.userName ?? '—'}</span> },
        { header: 'Acción', render: row => {
          const group = auditGroups.find(item => row.action.startsWith(item.prefix));
          return <Badge tone={auditTone(row.action)} dot={false}>{group && <Icon name={group.icon} size={13} />}{group?.label ?? row.action}</Badge>;
        } },
        { header: 'Detalle', render: row => <span className="small">{row.summary}</span> },
        { header: 'IP', render: row => <span className="mono muted small nowrap">{row.ip ?? '—'}</span> },
      ]} />
    {!exhausted && (latest?.length ?? 0) >= PAGE_SIZE && <div className="load-more">
      <button className="btn btn-secondary btn-sm" onClick={() => void loadMore()}>Cargar actividad anterior</button>
    </div>}
  </>;
}

import { useMemo, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/Icon';
import { customerStatus, type Tone } from '@/lib/labels';
import { initials } from '@/lib/format';
import type { CustomerStatus } from '@/types';

export interface Column<T> { header: string; render: (row: T) => ReactNode; align?: 'right'; sortValue?: (row: T) => string | number; className?: string }

/** Tabla con orden por columna, paginación y fila clicable opcional. */
export function DataTable<T extends { id: string }>({ columns, rows, emptyMessage = 'Aún no hay registros.', pageSize = 10, onRowClick, selectedId }: {
  columns: Column<T>[]; rows: T[]; emptyMessage?: string; pageSize?: number; onRowClick?: (row: T) => void; selectedId?: string;
}) {
  const [sortHeader, setSortHeader] = useState<string | null>(null);
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(0);
  const sortedRows = useMemo(() => {
    const column = columns.find(item => item.header === sortHeader && item.sortValue);
    if (!column?.sortValue) return rows;
    return [...rows].sort((first, second) => {
      const firstValue = column.sortValue?.(first) ?? '';
      const secondValue = column.sortValue?.(second) ?? '';
      const result = typeof firstValue === 'number' && typeof secondValue === 'number'
        ? firstValue - secondValue
        : String(firstValue).localeCompare(String(secondValue), 'es', { numeric: true, sensitivity: 'base' });
      return sortDirection === 'asc' ? result : -result;
    });
  }, [columns, rows, sortDirection, sortHeader]);
  const pageCount = Math.max(1, Math.ceil(sortedRows.length / pageSize));
  const safePage = Math.min(page, pageCount - 1);
  const visibleRows = sortedRows.slice(safePage * pageSize, (safePage + 1) * pageSize);
  function toggleSort(header: string) {
    if (sortHeader === header) setSortDirection(direction => direction === 'asc' ? 'desc' : 'asc');
    else { setSortHeader(header); setSortDirection('asc'); }
    setPage(0);
  }
  return (
    <div className="table-wrap">
      <div className="table-scroll">
        <table aria-rowcount={rows.length}>
          <thead><tr>{columns.map(c => <th key={c.header} className={[c.align, c.className].filter(Boolean).join(' ') || undefined} aria-sort={c.sortValue ? sortHeader === c.header ? sortDirection === 'asc' ? 'ascending' : 'descending' : 'none' : undefined}>
            {c.sortValue ? <button className="sort-button" onClick={() => toggleSort(c.header)}>{c.header}<span className="sort-mark">{sortHeader === c.header ? sortDirection === 'asc' ? '↑' : '↓' : '↕'}</span></button> : c.header}
          </th>)}</tr></thead>
          <tbody>
            {visibleRows.map(r => <tr key={r.id} className={[onRowClick ? 'clickable' : '', selectedId === r.id ? 'selected' : ''].join(' ').trim() || undefined}
              onClick={onRowClick ? event => { if (!(event.target as HTMLElement).closest('a, button')) onRowClick(r); } : undefined}
              onKeyDown={onRowClick ? event => { if (event.key === 'Enter' && event.target === event.currentTarget) onRowClick(r); } : undefined}
              tabIndex={onRowClick ? 0 : undefined}>
              {columns.map(c => <td key={c.header} className={[c.align, c.className].filter(Boolean).join(' ') || undefined}>{c.render(r)}</td>)}
            </tr>)}
          </tbody>
        </table>
      </div>
      {/* Fuera del área con scroll: en pantallas angostas el mensaje queda visible completo. */}
      {rows.length === 0 && <p className="table-empty" role="status">{emptyMessage}</p>}
      {pageCount > 1 && <nav className="table-pagination" aria-label="Paginación de resultados">
        <span>{safePage * pageSize + 1}–{Math.min((safePage + 1) * pageSize, sortedRows.length)} de {sortedRows.length}</span>
        <button className="btn btn-ghost btn-icon" onClick={() => setPage(current => Math.max(0, current - 1))} disabled={safePage === 0} aria-label="Página anterior"><Icon name="chevronLeft" /></button>
        <button className="btn btn-ghost btn-icon" onClick={() => setPage(current => Math.min(pageCount - 1, current + 1))} disabled={safePage === pageCount - 1} aria-label="Página siguiente"><Icon name="chevronRight" /></button>
      </nav>}
    </div>
  );
}

export function Badge({ tone, children, dot = true }: { tone: Tone; children: ReactNode; dot?: boolean }) {
  return <span className={`badge ${tone}`}>{dot && <span className="badge-dot" />}{children}</span>;
}

export function CustomerStatusBadge({ status }: { status: CustomerStatus }) {
  const meta = customerStatus[status] ?? customerStatus.activo;
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}

export function PageHeader({ title, note, actions }: { title: string; note?: ReactNode; actions?: ReactNode }) {
  return <header className="page-header">
    <div><h1>{title}</h1>{note && <p>{note}</p>}</div>
    {actions && <div className="page-actions">{actions}</div>}
  </header>;
}

/** Contenedor de sección con título opcional y acción a la derecha. */
export function Panel({ title, icon, action, children, className, flush }: { title?: ReactNode; icon?: IconName; action?: ReactNode; children: ReactNode; className?: string; flush?: boolean }) {
  return <section className={`panel${flush ? ' flush' : ''}${className ? ` ${className}` : ''}`}>
    {(title || action) && <header className="panel-header">
      {title && <h2>{icon && <Icon name={icon} size={17} />}{title}</h2>}
      {action}
    </header>}
    {children}
  </section>;
}

export interface SegmentOption<V extends string> { value: V; label: string; count?: number; tone?: Tone }

/** Grupo de filtros tipo "píldora" con contador. */
export function Segmented<V extends string>({ options, value, onChange, label }: { options: SegmentOption<V>[]; value: V; onChange: (value: V) => void; label: string }) {
  return <div className="segmented" role="group" aria-label={label}>
    {options.map(option => <button key={option.value} type="button" className={`${value === option.value ? 'active' : ''}${option.tone ? ` tone-${option.tone}` : ''}`} aria-pressed={value === option.value} onClick={() => onChange(option.value)}>
      {option.label}{option.count !== undefined && <span className="segmented-count">{option.count}</span>}
    </button>)}
  </div>;
}

export function EmptyState({ icon = 'check', title, text, action }: { icon?: IconName; title: string; text?: string; action?: ReactNode }) {
  return <div className="empty-state">
    <span className="empty-icon"><Icon name={icon} size={22} /></span>
    <strong>{title}</strong>{text && <p>{text}</p>}{action}
  </div>;
}

export function Avatar({ name, tone = 'neutral' }: { name: string; tone?: Tone }) {
  return <span className={`avatar ${tone}`} aria-hidden="true">{initials(name)}</span>;
}

export function SearchInput({ value, onChange, placeholder, label }: { value: string; onChange: (value: string) => void; placeholder: string; label: string }) {
  return <label className="search-field">
    <Icon name="search" size={17} /><span className="sr-only">{label}</span>
    <input type="search" value={value} onChange={event => onChange(event.target.value)} placeholder={placeholder} />
    {value && <button type="button" className="search-clear" onClick={() => onChange('')} aria-label="Limpiar búsqueda"><Icon name="x" size={15} /></button>}
  </label>;
}

/** Lista que muestra los primeros registros y crece a pedido. */
export function LimitedList<T>({ rows, render, step = 50 }: { rows: T[]; render: (row: T) => ReactNode; step?: number }) {
  const [limit, setLimit] = useState(step);
  return <div className="list-card">
    <ul className="record-list">{rows.slice(0, limit).map(render)}</ul>
    {rows.length > limit && <button className="btn btn-ghost show-more" onClick={() => setLimit(current => current + step)}>Mostrar más ({rows.length - limit})</button>}
  </div>;
}

/** Lista de definición compacta para fichas y paneles laterales. */
export function InfoList({ items }: { items: [label: string, value: ReactNode][] }) {
  return <dl className="info-list">{items.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

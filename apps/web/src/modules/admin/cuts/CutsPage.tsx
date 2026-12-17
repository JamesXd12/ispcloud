import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CutDialog } from '@/components/CutDialog';
import { Icon } from '@/components/Icon';
import { PaymentForm } from '@/components/RecordForms';
import { Avatar, Badge, DataTable, PageHeader, SearchInput, Segmented } from '@/components/ui';
import { accountMatches, useAccounts, type CustomerAccount } from '@/lib/insights';
import { daysFromToday, formatDate, formatDateTime, money, normalize, relativeDay, whatsappUrl } from '@/lib/format';
import { useAppData } from '@/lib/useAppData';
import type { CutEvent, CutEventType } from '@/types';

type View = 'por-cortar' | 'por-pagar' | 'suspendidos' | 'historial';

function CustomerCell({ account }: { account: CustomerAccount }) {
  return <Link className="cell-identity" to={`/admin/clientes?ver=${account.customer.id}`}>
    <Avatar name={account.customer.name} tone={account.customer.status === 'suspendido' ? 'bad' : account.pendingCut ? 'warn' : 'neutral'} />
    <div><strong>{account.customer.name}</strong><span>{account.customer.code} · {account.plan?.name ?? 'Sin plan'}</span></div>
  </Link>;
}

/** Severidad del atraso: más días, tono más fuerte. */
const lateTone = (days: number) => days >= 30 ? 'bad' : days >= 7 ? 'warn' : 'neutral';

export default function CutsPage() {
  const accounts = useAccounts();
  const { cutEvents, customers } = useAppData();
  const [params, setParams] = useSearchParams();
  const view = (params.get('vista') as View | null) ?? 'por-cortar';
  const [query, setQuery] = useState('');
  const [action, setAction] = useState<{ customerId: string; type: CutEventType } | null>(null);
  const [collect, setCollect] = useState<string | null>(null);

  const pendingCut = accounts.filter(account => account.pendingCut).sort((a, b) => b.daysOverdue - a.daysOverdue);
  const toPay = accounts.filter(account => account.customer.status === 'activo' && account.hasPendingPayment && !account.pendingCut)
    .sort((a, b) => (a.customer.nextCutDate ?? '').localeCompare(b.customer.nextCutDate ?? ''));
  const suspended = accounts.filter(account => account.customer.status === 'suspendido');
  const lastSuspension = (customerId: string) => cutEvents.find(event => event.customerId === customerId && event.type === 'suspension');
  const nameOf = (id: string) => customers.find(customer => customer.id === id)?.name ?? '—';

  const filter = (list: CustomerAccount[]) => list.filter(account => accountMatches(account, query)).map(account => ({ ...account, id: account.customer.id }));
  const history = cutEvents.filter(event => !normalize(query) || normalize(`${nameOf(event.customerId)} ${event.reason} ${event.user}`).includes(normalize(query)));

  const setView = (next: View) => { const nextParams = new URLSearchParams(params); nextParams.set('vista', next); setParams(nextParams, { replace: true }); };

  return <>
    <PageHeader title="Cortes y reconexiones" note="Gestiona avisos, suspensiones y reconexiones de servicio." />

    <div className="toolbar">
      <Segmented label="Vista" value={view} onChange={setView} options={[
        { value: 'por-cortar', label: 'Por cortar', count: pendingCut.length, tone: 'warn' },
        { value: 'por-pagar', label: 'Pago pendiente', count: toPay.length },
        { value: 'suspendidos', label: 'Suspendidos', count: suspended.length },
        { value: 'historial', label: 'Historial' },
      ]} />
      <SearchInput value={query} onChange={setQuery} placeholder="Buscar cliente" label="Buscar en cortes" />
    </div>

    {view === 'por-cortar' && <DataTable rows={filter(pendingCut)} emptyMessage="Ningún cliente activo con facturas vencidas. ¡Todo al día!" columns={[
      { header: 'Cliente', sortValue: row => row.customer.name, render: row => <CustomerCell account={row} /> },
      { header: 'Vencidas', sortValue: row => row.overdueInvoices, render: row => `${row.overdueInvoices} ${row.overdueInvoices === 1 ? 'factura' : 'facturas'}` },
      { header: 'Atraso', sortValue: row => row.daysOverdue, render: row => <Badge tone={lateTone(row.daysOverdue)} dot={false}>{row.daysOverdue} {row.daysOverdue === 1 ? 'día' : 'días'}</Badge> },
      { header: 'Fecha límite', className: 'hide-md', render: row => row.customer.nextCutDate ? formatDate(row.customer.nextCutDate) : '—' },
      { header: 'Saldo', align: 'right', sortValue: row => row.debt, render: row => <span className="amount bad">{money(row.debt)}</span> },
      { header: 'Acciones', align: 'right', render: row => <div className="row-buttons">
        <button data-write className="btn btn-ghost btn-sm" onClick={() => setCollect(row.customer.id)}>Cobrar</button>
        <button data-write className="btn btn-danger-soft btn-sm" onClick={() => setAction({ customerId: row.customer.id, type: 'suspension' })}><Icon name="power" size={14} />Suspender</button>
      </div> },
    ]} />}

    {view === 'por-pagar' && <DataTable rows={filter(toPay)} emptyMessage="No hay pagos pendientes por vencer." columns={[
      { header: 'Cliente', sortValue: row => row.customer.name, render: row => <CustomerCell account={row} /> },
      { header: 'Fecha límite', sortValue: row => row.customer.nextCutDate ?? '', render: row => {
        if (!row.customer.nextCutDate) return '—';
        const diff = daysFromToday(row.customer.nextCutDate);
        return <span className={diff <= 3 ? 'warn-text' : ''}>{relativeDay(row.customer.nextCutDate)}{diff > 1 ? ` · en ${diff} días` : ''}</span>;
      } },
      { header: 'Saldo', align: 'right', sortValue: row => row.debt, render: row => <span className="amount">{money(row.debt)}</span> },
      { header: 'Acciones', align: 'right', render: row => <div className="row-buttons">
        <a className="btn btn-ghost btn-sm" href={`${whatsappUrl(row.customer.phone)}?text=${encodeURIComponent(`Hola ${row.customer.name.split(' ')[0]}, le recordamos que su pago de internet vence pronto.`)}`} target="_blank" rel="noreferrer"><Icon name="message" size={14} />Recordar</a>
        <button data-write className="btn btn-secondary btn-sm" onClick={() => setCollect(row.customer.id)}>Cobrar</button>
      </div> },
    ]} />}

    {view === 'suspendidos' && <DataTable rows={filter(suspended)} emptyMessage="No hay clientes suspendidos." columns={[
      { header: 'Cliente', sortValue: row => row.customer.name, render: row => <CustomerCell account={row} /> },
      { header: 'Suspendido', render: row => { const event = lastSuspension(row.customer.id); return event ? <div className="cell-stack"><span>{formatDateTime(event.date)}</span><span>{event.reason}</span></div> : '—'; } },
      { header: 'Saldo', align: 'right', sortValue: row => row.debt, render: row => <span className={row.debt > 0 ? 'amount bad' : 'amount muted'}>{money(row.debt)}</span> },
      { header: 'Acciones', align: 'right', render: row => <div className="row-buttons">
        {row.debt > 0 && <button data-write className="btn btn-ghost btn-sm" onClick={() => setCollect(row.customer.id)}>Cobrar</button>}
        <button data-write className="btn btn-primary btn-sm" onClick={() => setAction({ customerId: row.customer.id, type: 'reconexion' })}><Icon name="plug" size={14} />Reconectar</button>
      </div> },
    ]} />}

    {view === 'historial' && <DataTable<CutEvent> rows={history} pageSize={15} emptyMessage="Sin registros en el historial." columns={[
      { header: 'Fecha', sortValue: row => row.date, render: row => formatDateTime(row.date) },
      { header: 'Cliente', sortValue: row => nameOf(row.customerId), render: row => <Link to={`/admin/clientes?ver=${row.customerId}`} className="strong">{nameOf(row.customerId)}</Link> },
      { header: 'Acción', render: row => <Badge tone={row.type === 'suspension' ? 'bad' : 'ok'}>{row.type === 'suspension' ? 'Suspensión' : 'Reconexión'}</Badge> },
      { header: 'Motivo', render: row => <div className="cell-stack"><span>{row.reason}</span>{row.note && <span>{row.note}</span>}</div> },
      { header: 'Usuario', className: 'hide-md', render: row => <div className="cell-stack"><span>{row.user}</span><span>{row.source === 'manual' ? 'Manual' : 'Automático'}</span></div> },
    ]} />}

    {action && <CutDialog customerId={action.customerId} type={action.type} onClose={() => setAction(null)} />}
    {collect && <PaymentForm customerId={collect} onClose={() => setCollect(null)} />}
  </>;
}

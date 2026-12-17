import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Icon } from '@/components/Icon';
import { InvoiceForm, MonthlyInvoicesForm } from '@/components/BillingForms';
import { ConfirmDialog } from '@/components/overlays';
import { PaymentForm } from '@/components/RecordForms';
import { Badge, DataTable, PageHeader, SearchInput, Segmented } from '@/components/ui';
import { notify } from '@/components/Toast';
import { invoiceBalance, paidByInvoice } from '@/lib/billing';
import { deleteInvoice } from '@/lib/repository';
import { invoiceStatus } from '@/lib/labels';
import { formatDate, formatPeriod, localDateInput, money, normalize } from '@/lib/format';
import { useAppData } from '@/lib/useAppData';
import type { Invoice, InvoiceStatus, Payment } from '@/types';

type View = 'facturas' | 'pagos';

/** Facturación y pagos en una sola pantalla. */
export default function CollectionsPage() {
  const { customers, invoices, payments } = useAppData();
  const [params] = useSearchParams();
  const [view, setView] = useState<View>(params.get('vista') === 'pagos' ? 'pagos' : 'facturas');
  const [status, setStatus] = useState<'todas' | InvoiceStatus>('todas');
  const [query, setQuery] = useState('');
  const [collect, setCollect] = useState<{ customerId?: string; invoiceId?: string } | null>(null);
  const [editing, setEditing] = useState<Payment | null>(null);
  const [creating, setCreating] = useState<'month' | 'single' | null>(null);
  const [toVoid, setToVoid] = useState<Invoice | null>(null);
  const paid = paidByInvoice(payments);
  const month = localDateInput().slice(0, 7);
  const nameOf = (id: string) => customers.find(customer => customer.id === id)?.name ?? '—';
  const matches = (customerId: string, id: string) => !normalize(query) || normalize(`${nameOf(customerId)} ${id}`).includes(normalize(query));

  const billed = invoices.filter(invoice => invoice.period === month).reduce((sum, invoice) => sum + invoice.amount, 0);
  const collected = payments.filter(payment => payment.date.startsWith(month)).reduce((sum, payment) => sum + payment.amount, 0);
  const pending = invoices.filter(invoice => invoice.status === 'pendiente').reduce((sum, invoice) => sum + invoiceBalance(invoice, paid), 0);
  const overdue = invoices.filter(invoice => invoice.status === 'vencida').reduce((sum, invoice) => sum + invoiceBalance(invoice, paid), 0);
  const rate = billed ? Math.round((collected / billed) * 100) : 0;

  const invoiceRows = invoices.filter(invoice => (status === 'todas' || invoice.status === status) && matches(invoice.customerId, invoice.id))
    .sort((a, b) => b.period.localeCompare(a.period));
  const paymentRows = payments.filter(payment => matches(payment.customerId, payment.id)).sort((a, b) => b.date.localeCompare(a.date));

  return <>
    <PageHeader title="Cobros" note={<span className="capitalize">{formatPeriod(month)}</span>}
      actions={<>
        <button data-write className="btn btn-ghost" onClick={() => setCreating('single')} disabled={customers.length === 0}><Icon name="plus" size={16} />Factura</button>
        <button data-write className="btn btn-secondary" onClick={() => setCreating('month')}><Icon name="calendar" size={16} />Generar facturas del mes</button>
        <button data-write className="btn btn-primary" onClick={() => setCollect({})}><Icon name="plus" size={16} />Registrar pago</button>
      </>} />

    <section className="summary-strip">
      <div className="summary-item tone-neutral"><span>Facturado del mes</span><b>{money(billed)}</b></div>
      <div className="summary-item tone-ok"><span>Cobrado del mes</span><b>{money(collected)}</b><div className="progress"><span style={{ width: `${Math.min(rate, 100)}%` }} /></div><small>{rate}% del facturado</small></div>
      <div className="summary-item tone-warn"><span>Por cobrar</span><b>{money(pending)}</b></div>
      <div className="summary-item tone-bad"><span>Vencido</span><b>{money(overdue)}</b></div>
    </section>

    <div className="toolbar">
      <Segmented label="Vista" value={view} onChange={setView} options={[{ value: 'facturas', label: 'Facturas', count: invoices.length }, { value: 'pagos', label: 'Pagos', count: payments.length }]} />
      {view === 'facturas' && <select className="select" value={status} onChange={event => setStatus(event.target.value as 'todas' | InvoiceStatus)} aria-label="Estado de factura">
        <option value="todas">Todos los estados</option><option value="pendiente">Pendientes</option><option value="vencida">Vencidas</option><option value="pagada">Pagadas</option>
      </select>}
      <SearchInput value={query} onChange={setQuery} placeholder="Cliente o número" label="Buscar cobros" />
    </div>

    {view === 'facturas' ? <DataTable<Invoice> rows={invoiceRows} pageSize={12} emptyMessage={invoices.length ? 'No hay facturas con ese filtro.' : 'Aún no hay facturas. Usa «Generar facturas del mes» para crear las mensualidades.'} columns={[
      { header: 'Factura', sortValue: row => row.id, render: row => <div className="cell-stack"><span className="mono">{row.id}</span><span>{row.concept ?? 'Mensualidad'}</span></div> },
      { header: 'Cliente', sortValue: row => nameOf(row.customerId), render: row => <Link className="strong" to={`/admin/clientes?ver=${row.customerId}`}>{nameOf(row.customerId)}</Link> },
      { header: 'Periodo', sortValue: row => row.period, render: row => <span className="capitalize">{formatPeriod(row.period)}</span> },
      { header: 'Vence', className: 'hide-md', sortValue: row => row.dueDate ?? '', render: row => formatDate(row.dueDate) },
      { header: 'Estado', sortValue: row => row.status, render: row => <Badge tone={invoiceStatus[row.status].tone}>{invoiceStatus[row.status].label}</Badge> },
      { header: 'Monto', align: 'right', sortValue: row => row.amount, render: row => <div className="cell-stack"><span>{money(row.amount)}</span>{row.status !== 'pagada' && (paid.get(row.id) ?? 0) > 0 && <span>saldo {money(invoiceBalance(row, paid))}</span>}</div> },
      { header: '', align: 'right', render: row => row.status !== 'pagada' ? <div className="row-buttons">
        <button data-write className="btn btn-ghost btn-sm" onClick={() => setCollect({ customerId: row.customerId, invoiceId: row.id })}>Cobrar</button>
        {!paid.has(row.id) && <button data-write className="btn btn-ghost btn-icon btn-sm danger-text" onClick={() => setToVoid(row)} aria-label={`Anular factura ${row.id}`}><Icon name="trash" size={15} /></button>}
      </div> : null },
    ]} /> : <DataTable<Payment> rows={paymentRows} pageSize={12} emptyMessage="Sin pagos registrados." columns={[
      { header: 'Fecha', sortValue: row => row.date, render: row => formatDate(row.date) },
      { header: 'Cliente', sortValue: row => nameOf(row.customerId), render: row => <Link className="strong" to={`/admin/clientes?ver=${row.customerId}`}>{nameOf(row.customerId)}</Link> },
      { header: 'Factura', render: row => <span className="mono">{row.invoiceId}</span> },
      { header: 'Método', sortValue: row => row.method, render: row => row.method },
      { header: 'Registró', className: 'hide-md', render: row => row.user ?? '—' },
      { header: 'Monto', align: 'right', sortValue: row => row.amount, render: row => <span className="amount">{money(row.amount)}</span> },
      { header: '', align: 'right', render: row => <button data-write className="btn btn-ghost btn-icon btn-sm" onClick={() => setEditing(row)} aria-label="Editar pago"><Icon name="edit" size={15} /></button> },
    ]} />}

    {collect && <PaymentForm customerId={collect.customerId} invoiceId={collect.invoiceId} onClose={() => setCollect(null)} />}
    {creating === 'month' && <MonthlyInvoicesForm onClose={() => setCreating(null)} />}
    {creating === 'single' && <InvoiceForm onClose={() => setCreating(null)} />}
    {toVoid && <ConfirmDialog title="Anular factura" confirmLabel="Anular" text={<>Se eliminará la factura <b>{toVoid.id}</b> de {nameOf(toVoid.customerId)} por {money(toVoid.amount)}. Esta acción no se puede deshacer.</>}
      onConfirm={() => { if (deleteInvoice(toVoid.id)) notify('Factura anulada'); else notify('La factura ya tiene pagos y no se puede anular.', 'bad'); }} onClose={() => setToVoid(null)} />}
    {editing && <PaymentForm payment={editing} onClose={() => setEditing(null)} />}
  </>;
}

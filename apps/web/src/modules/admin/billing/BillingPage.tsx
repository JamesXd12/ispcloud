import { useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { customersApi, invoicesApi, paymentsApi } from '@/api/resources';
import { useApi } from '@/api/useApi';
import { MonthlyInvoicesForm, PaymentForm, StatusForm } from '@/components/BillingForms';
import { InvoiceRow, PaymentRow } from '@/components/BillingRows';
import { CustomerRow } from '@/components/CustomerRow';
import { Icon } from '@/components/Icon';
import { LoadState } from '@/components/LoadState';
import { EmptyState, LimitedList, PageHeader, Segmented } from '@/components/ui';
import { billingMonths, currentPeriod, formatPeriod, money, total, whatsappUrl } from '@/lib/format';
import type { Customer } from '@/types';

type View = 'morosos' | 'facturas' | 'pagos';
const VIEWS: { value: View; label: string }[] = [{ value: 'morosos', label: 'Morosos' }, { value: 'facturas', label: 'Facturas' }, { value: 'pagos', label: 'Pagos' }];

export default function BillingPage() {
  const [params, setParams] = useSearchParams();
  const view = VIEWS.find(item => item.value === params.get('ver'))?.value ?? 'morosos';
  const [dialog, setDialog] = useState<'invoices' | 'payment' | null>(null);
  const [period, setPeriod] = useState(currentPeriod());
  /** Cambia al guardar: cada vista vuelve a pedir sus datos. */
  const [version, setVersion] = useState(0);
  const changed = () => setVersion(current => current + 1);
  const show = (next: View) => setParams(next === 'morosos' ? {} : { ver: next }, { replace: true });

  return <>
    <PageHeader title="Cobranza" actions={<>
      <button data-write className="btn btn-secondary" onClick={() => setDialog('invoices')}><Icon name="file" size={16} />Generar facturas</button>
      <button data-write className="btn btn-primary" onClick={() => setDialog('payment')}><Icon name="wallet" size={16} />Registrar pago</button>
    </>} />
    <div className="toolbar">
      <Segmented label="Vista de cobranza" options={VIEWS} value={view} onChange={show} />
      {view !== 'morosos' && <select className="select" value={period} onChange={event => setPeriod(event.target.value)} aria-label="Mes">
        {billingMonths(12).map(month => <option key={month} value={month}>{formatPeriod(month)}</option>)}
      </select>}
    </div>
    {view === 'morosos' ? <Debtors version={version} onChanged={changed} /> : view === 'facturas' ? <Invoices period={period} version={version} onChanged={changed} /> : <Payments period={period} version={version} onChanged={changed} />}
    {dialog === 'invoices' && <MonthlyInvoicesForm onClose={() => setDialog(null)} onSaved={month => { setPeriod(month); show('facturas'); changed(); }} />}
    {dialog === 'payment' && <PaymentForm onClose={() => setDialog(null)} onSaved={changed} />}
  </>;
}

const Summary = ({ children }: { children: ReactNode }) => <p className="list-summary">{children}</p>;

/** Clientes con facturas vencidas, primero los más atrasados. */
function Debtors({ version, onChanged }: { version: number; onChanged: () => void }) {
  const { data, error, reload } = useApi(() => customersApi.list(), [version], { refreshMs: 60_000 });
  const [paying, setPaying] = useState<Customer | null>(null);
  const [switching, setSwitching] = useState<Customer | null>(null);
  if (!data) return <LoadState error={error} onRetry={reload} />;
  const debtors = data.filter(customer => customer.overdue > 0).sort((a, b) => a.overdueSince!.localeCompare(b.overdueSince!) || b.overdue - a.overdue);
  return <>
    {debtors.length ? <>
      <Summary><b>{debtors.length}</b> {debtors.length === 1 ? 'cliente debe' : 'clientes deben'} <b>{money(total(debtors.map(customer => customer.overdue)))}</b> vencidos</Summary>
      <LimitedList rows={debtors} render={customer => <CustomerRow key={customer.id} customer={customer} actions={<>
        <a className="btn btn-ghost btn-icon btn-sm" href={whatsappUrl(customer.phone)} target="_blank" rel="noreferrer" aria-label={`Escribir por WhatsApp a ${customer.name}`}><Icon name="message" size={16} /></a>
        <button data-write className={`btn btn-sm ${customer.status === 'activo' ? 'btn-danger-soft' : 'btn-ghost'}`} onClick={() => setSwitching(customer)}><Icon name="power" size={15} />{customer.status === 'activo' ? 'Cortar' : 'Reactivar'}</button>
        <button data-write className="btn btn-secondary btn-sm" onClick={() => setPaying(customer)}><Icon name="wallet" size={15} />Cobrar</button>
      </>} />} />
    </> : <EmptyState title="Nadie tiene facturas vencidas" />}
    {paying && <PaymentForm customer={paying} onClose={() => setPaying(null)} onSaved={onChanged} />}
    {switching && <StatusForm customer={switching} onClose={() => setSwitching(null)} onSaved={onChanged} />}
  </>;
}

interface MonthProps { period: string; version: number; onChanged: () => void }

function Invoices({ period, version, onChanged }: MonthProps) {
  const { data, error, reload } = useApi(async () => ({ period, rows: await invoicesApi.list(period) }), [period, version], { refreshMs: 60_000 });
  if (data?.period !== period) return <LoadState error={error} onRetry={reload} />;
  const { rows } = data;
  if (!rows.length) return <EmptyState icon="file" title={`Sin facturas en ${formatPeriod(period)}`} text="Usa «Generar facturas» para crear las mensualidades." />;
  return <>
    <Summary><b>{rows.length}</b> {rows.length === 1 ? 'factura' : 'facturas'} por <b>{money(total(rows.map(row => row.amount)))}</b> · falta cobrar <b>{money(total(rows.map(row => row.balance)))}</b></Summary>
    <LimitedList key={period} rows={rows} render={invoice => <InvoiceRow key={invoice.id} invoice={invoice} onChanged={onChanged} />} />
  </>;
}

function Payments({ period, version, onChanged }: MonthProps) {
  const { data, error, reload } = useApi(async () => ({ period, rows: await paymentsApi.list(period) }), [period, version], { refreshMs: 60_000 });
  if (data?.period !== period) return <LoadState error={error} onRetry={reload} />;
  const { rows } = data;
  if (!rows.length) return <EmptyState icon="wallet" title={`Sin pagos en ${formatPeriod(period)}`} />;
  const cash = total(rows.filter(row => row.method === 'efectivo').map(row => row.amount));
  const all = total(rows.map(row => row.amount));
  return <>
    <Summary>Cobrado <b>{money(all)}</b> · efectivo <b>{money(cash)}</b> · banco <b>{money(all - cash)}</b></Summary>
    <LimitedList key={period} rows={rows} render={payment => <PaymentRow key={payment.id} payment={payment} onChanged={onChanged} />} />
  </>;
}

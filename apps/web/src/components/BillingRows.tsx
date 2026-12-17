import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '@/api/client';
import { invoicesApi, paymentsApi } from '@/api/resources';
import { Icon } from '@/components/Icon';
import { ConfirmDialog } from '@/components/overlays';
import { notify } from '@/components/Toast';
import { Badge } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { formatDate, formatPeriod, money } from '@/lib/format';
import { invoiceStatus, paymentMethod } from '@/lib/labels';
import type { Invoice, Payment } from '@/types';

const concept = (item: { concept: string | null; period: string }) => item.concept ?? `Mensualidad de ${formatPeriod(item.period)}`;

async function run(action: () => Promise<unknown>, message: string, onChanged: () => void) {
  try { await action(); notify(message); onChanged(); } catch (caught) { notify(caught instanceof ApiError ? caught.message : 'No se pudo anular.', 'bad'); }
}

export function InvoiceRow({ invoice, showCustomer = true, onChanged }: { invoice: Invoice; showCustomer?: boolean; onChanged: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const status = invoiceStatus[invoice.status];
  const partial = invoice.balance > 0 && invoice.balance < invoice.amount;
  return <li className="record">
    <div className="record-main">
      {showCustomer ? <Link className="record-link" to={`/admin/clientes/${invoice.customerId}`}><strong>{invoice.customerName}</strong></Link> : <strong>{concept(invoice)}</strong>}
      <span>{showCustomer && `${concept(invoice)} · `}vence el {formatDate(invoice.dueDate)}</span>
    </div>
    <Badge tone={status.tone}>{status.label}</Badge>
    <div className="record-amount"><b>{money(invoice.amount)}</b>{partial && <span>falta {money(invoice.balance)}</span>}</div>
    {invoice.balance === invoice.amount && <div className="record-actions"><button data-write className="btn btn-ghost btn-sm" onClick={() => setConfirming(true)} aria-label={`Anular ${concept(invoice)} de ${invoice.customerName}`}><Icon name="trash" size={15} />Anular</button></div>}
    {confirming && <ConfirmDialog title="Anular factura" confirmLabel="Anular" text={<>{concept(invoice)} de {invoice.customerName} por {money(invoice.amount)}. Dejará de contar como deuda. Si es la mensualidad, podrás generarla otra vez.</>}
      onClose={() => setConfirming(false)} onConfirm={() => void run(() => invoicesApi.remove(invoice.id), 'Factura anulada', onChanged)} />}
  </li>;
}

export function PaymentRow({ payment, showCustomer = true, onChanged }: { payment: Payment; showCustomer?: boolean; onChanged: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const isAdmin = useAuth().can('admin');
  return <li className="record">
    <div className="record-main">
      {showCustomer ? <Link className="record-link" to={`/admin/clientes/${payment.customerId}`}><strong>{payment.customerName}</strong></Link> : <strong>{formatDate(payment.date)}</strong>}
      <span>{showCustomer && `${formatDate(payment.date)} · `}{paymentMethod[payment.method]} · {concept(payment)}{payment.user && ` · registró ${payment.user}`}</span>
    </div>
    <div className="record-amount"><b className="ok-text">{money(payment.amount)}</b></div>
    {isAdmin && <div className="record-actions"><button className="btn btn-ghost btn-sm" onClick={() => setConfirming(true)} aria-label={`Anular el pago de ${payment.customerName} por ${money(payment.amount)}`}><Icon name="trash" size={15} />Anular</button></div>}
    {confirming && <ConfirmDialog title="Anular pago" confirmLabel="Anular" text={<>Se quitará el pago de {money(payment.amount)} de {payment.customerName} y la factura recuperará ese saldo. No se puede deshacer.</>}
      onClose={() => setConfirming(false)} onConfirm={() => void run(() => paymentsApi.remove(payment.id), 'Pago anulado', onChanged)} />}
  </li>;
}

import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ApiError } from '@/api/client';
import { customersApi } from '@/api/resources';
import { useApi } from '@/api/useApi';
import { ChargeForm, PaymentForm, StatusForm } from '@/components/BillingForms';
import { InvoiceRow, PaymentRow } from '@/components/BillingRows';
import { CustomerForm } from '@/components/CustomerForm';
import { Icon } from '@/components/Icon';
import { LoadState } from '@/components/LoadState';
import { ConfirmDialog } from '@/components/overlays';
import { TaskForm, TaskList } from '@/components/TaskList';
import { notify } from '@/components/Toast';
import { CustomerStatusBadge, EmptyState, InfoList, Panel } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { formatDate, money, whatsappUrl } from '@/lib/format';
import { directionsUrl } from '@/lib/geo';
import type { Customer } from '@/types';

type Dialog = 'edit' | 'payment' | 'status' | 'charge' | 'task' | 'delete' | null;

/** Ficha del cliente: todo en una página, sin pestañas. */
export default function CustomerDetailPage() {
  const { customerId = '' } = useParams();
  const { data, error, reload } = useApi(() => customersApi.get(customerId), [customerId], { refreshMs: 60_000 });
  const [dialog, setDialog] = useState<Dialog>(null);
  const navigate = useNavigate();
  const back = <Link className="back-link" to="/admin/clientes"><Icon name="chevronLeft" size={16} />Clientes</Link>;

  if (!data) return <>{back}<LoadState error={error} onRetry={reload} /></>;
  const { customer, invoices, payments, tasks } = data;
  const close = () => setDialog(null);
  const changed = () => void reload();

  async function remove() {
    try {
      await customersApi.remove(customer.id);
      notify('Cliente eliminado');
      navigate('/admin/clientes', { replace: true });
    } catch (caught) { notify(caught instanceof ApiError ? caught.message : 'No se pudo eliminar.', 'bad'); }
  }

  return <>
    {back}
    <header className="profile-header">
      <div className="profile-title"><h1>{customer.name} <CustomerStatusBadge status={customer.status} /></h1><p>{customer.code}{customer.cutAt && ` · cortado desde el ${formatDate(customer.cutAt)}`}</p></div>
      <div className="page-actions">
        <button data-write className="btn btn-ghost" onClick={() => setDialog('edit')}><Icon name="edit" size={16} />Editar</button>
        <button data-write className={`btn ${customer.status === 'activo' ? 'btn-danger-soft' : 'btn-secondary'}`} onClick={() => setDialog('status')}><Icon name="power" size={16} />{customer.status === 'activo' ? 'Marcar corte' : 'Reactivar'}</button>
        {customer.balance > 0 && <button data-write className="btn btn-primary" onClick={() => setDialog('payment')}><Icon name="wallet" size={16} />Registrar pago</button>}
      </div>
    </header>
    <div className="contact-actions">
      <a className="btn btn-secondary" href={whatsappUrl(customer.phone)} target="_blank" rel="noreferrer"><Icon name="message" size={16} />WhatsApp</a>
      <a className="btn btn-secondary" href={`tel:${customer.phone.replace(/[^\d+]/g, '')}`}><Icon name="phone" size={16} />Llamar</a>
      {customer.lat !== null && customer.lng !== null && <a className="btn btn-secondary" href={directionsUrl({ lat: customer.lat, lng: customer.lng })} target="_blank" rel="noreferrer"><Icon name="navigation" size={16} />Cómo llegar</a>}
    </div>

    <div className="two-columns detail">
      <div className="stack">
        <Panel title="Servicio y contacto" icon="user">
          <div className={`balance ${customer.overdue > 0 ? 'bad' : customer.balance > 0 ? 'warn' : 'ok'}`}>
            <span>{customer.balance > 0 ? 'Debe' : 'Saldo'}</span><strong>{customer.balance > 0 ? money(customer.balance) : 'Al día'}</strong>
            {customer.overdue > 0 && <small>{money(customer.overdue)} vencido desde el {formatDate(customer.overdueSince ?? undefined)}</small>}
          </div>
          <InfoList items={[
            ['Plan', customer.planName ? `${customer.planName} · ${money(customer.price ?? 0)} al mes` : 'Sin plan (no se factura)'], ['Día de corte', `${customer.cutDay} de cada mes`],
            ['Teléfono', customer.phone], ['Dirección', customer.address ?? '—'], ['Referencia', customer.reference ?? '—'],
          ]} />
        </Panel>
        <NotesPanel key={customer.id} customer={customer} onSaved={changed} />
        {!invoices.length && <button data-write className="btn btn-ghost btn-sm danger-text align-start" onClick={() => setDialog('delete')}><Icon name="trash" size={15} />Eliminar cliente</button>}
      </div>
      <div className="stack">
        <Panel title="Facturas" icon="file" flush action={<button data-write className="btn btn-ghost btn-sm" onClick={() => setDialog('charge')}><Icon name="plus" size={15} />Agregar cobro</button>}>
          {invoices.length ? <ul className="record-list">{invoices.map(invoice => <InvoiceRow key={invoice.id} invoice={invoice} showCustomer={false} onChanged={changed} />)}</ul> : <EmptyState icon="file" title="Sin facturas" />}
        </Panel>
        <Panel title="Pagos" icon="wallet" flush>
          {payments.length ? <ul className="record-list">{payments.map(payment => <PaymentRow key={payment.id} payment={payment} showCustomer={false} onChanged={changed} />)}</ul> : <EmptyState icon="wallet" title="Sin pagos" />}
        </Panel>
        <Panel title="Tareas" icon="calendar" flush action={<button data-write className="btn btn-ghost btn-sm" onClick={() => setDialog('task')}><Icon name="plus" size={15} />Nueva tarea</button>}>
          {tasks.length ? <TaskList tasks={tasks} showCustomer={false} onChanged={changed} /> : <EmptyState icon="calendar" title="Sin tareas" />}
        </Panel>
      </div>
    </div>

    {dialog === 'edit' && <CustomerForm customer={customer} onClose={close} onSaved={changed} />}
    {dialog === 'payment' && <PaymentForm customer={customer} onClose={close} onSaved={changed} />}
    {dialog === 'status' && <StatusForm customer={customer} onClose={close} onSaved={changed} />}
    {dialog === 'charge' && <ChargeForm customer={customer} onClose={close} onSaved={changed} />}
    {dialog === 'task' && <TaskForm customer={customer} onClose={close} onSaved={changed} />}
    {dialog === 'delete' && <ConfirmDialog title="Eliminar cliente" text={<>Se eliminará a «{customer.name}» con sus notas; sus tareas quedan sin cliente. No se puede deshacer.</>} onClose={close} onConfirm={() => void remove()} />}
  </>;
}

/** Un solo texto libre por cliente: datos del equipo, acuerdos, historial. */
function NotesPanel({ customer, onSaved }: { customer: Customer; onSaved: () => void }) {
  const { can } = useAuth();
  const saved = customer.notes ?? '';
  const [text, setText] = useState(saved);
  const [base, setBase] = useState(saved);
  const [saving, setSaving] = useState(false);
  const dirty = text !== base;
  // Muestra lo que escribió otra persona, salvo que aquí haya algo sin guardar.
  useEffect(() => { if (text === base) { setText(saved); setBase(saved); } }, [saved]); // eslint-disable-line react-hooks/exhaustive-deps

  async function save() {
    setSaving(true);
    try {
      const updated = await customersApi.update(customer.id, { notes: text || null });
      setText(updated.notes ?? ''); setBase(updated.notes ?? '');
      notify('Notas guardadas'); onSaved();
    } catch (caught) { notify(caught instanceof ApiError ? caught.message : 'No se pudo guardar.', 'bad'); } finally { setSaving(false); }
  }

  return <Panel title="Notas" icon="note" className="notes-panel">
    <textarea aria-label="Notas del cliente" rows={Math.min(12, Math.max(4, text.split('\n').length + 1))} maxLength={4000} value={text} readOnly={!can('operador')} onChange={event => setText(event.target.value)} placeholder="Equipo instalado, usuario PPPoE, acuerdos de pago…" />
    {dirty && saved !== base && <p className="warn-text small">Otra persona cambió estas notas mientras escribías. Si guardas, reemplazas su versión.</p>}
    {dirty && <footer className="form-footer">
      <button className="btn btn-ghost btn-sm" onClick={() => { setText(saved); setBase(saved); }} disabled={saving}>Descartar</button>
      <button className="btn btn-primary btn-sm" onClick={() => void save()} disabled={saving}>{saving ? 'Guardando…' : 'Guardar notas'}</button>
    </footer>}
  </Panel>;
}

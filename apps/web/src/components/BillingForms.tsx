import { useMemo, useState, type FormEvent } from 'react';
import { FormDialog, FormFooter } from '@/components/RecordForms';
import { notify } from '@/components/Toast';
import { monthlyInvoices } from '@/lib/billing';
import { addDays, formatDate, formatPeriod, localDateInput, money } from '@/lib/format';
import { addMonthlyInvoices, newId, saveInvoice } from '@/lib/repository';
import { useAppData } from '@/lib/useAppData';

/** Genera de una vez la mensualidad de los clientes activos que aún no la tienen. */
export function MonthlyInvoicesForm({ onClose }: { onClose: () => void }) {
  const data = useAppData();
  const [period, setPeriod] = useState(localDateInput().slice(0, 7));
  const [dueDate, setDueDate] = useState(localDateInput(addDays(new Date(), 5)));
  const { invoices, alreadyBilled, withoutPlan } = useMemo(() => monthlyInvoices(data, period, dueDate), [data, period, dueDate]);
  const sum = invoices.reduce((total, invoice) => total + invoice.amount, 0);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!invoices.length) return;
    addMonthlyInvoices(invoices, dueDate);
    notify(`${invoices.length} ${invoices.length === 1 ? 'factura generada' : 'facturas generadas'} por ${money(sum)}`);
    onClose();
  }

  return <FormDialog title="Generar facturas del mes" subtitle="Una por cada cliente activo, según el precio de su plan." onClose={onClose}>
    <form className="record-form" onSubmit={submit}>
      <div className="form-grid">
        <label>Mes<input type="month" required value={period} onChange={event => setPeriod(event.target.value)} /></label>
        <label>Fecha límite de pago<input type="date" required value={dueDate} onChange={event => setDueDate(event.target.value)} /></label>
      </div>
      <div className="cash-expected"><span>{period ? formatPeriod(period) : 'Elige un mes'}</span><strong>{invoices.length} {invoices.length === 1 ? 'factura' : 'facturas'} · {money(sum)}</strong>
        <small>{alreadyBilled > 0 ? `${alreadyBilled} ya tenían la factura de ese mes. ` : ''}Los suspendidos y pendientes de instalación no se facturan.</small></div>
      {withoutPlan.length > 0 && <p className="form-hint warn">Sin plan con precio, no se facturan: {withoutPlan.slice(0, 3).map(customer => customer.name).join(', ')}{withoutPlan.length > 3 ? ` y ${withoutPlan.length - 3} más` : ''}.</p>}
      {dueDate < localDateInput() && <p className="form-hint warn">La fecha límite ya pasó: las facturas quedarán vencidas desde el inicio.</p>}
      <p className="form-hint">También se actualiza la fecha límite de pago de esos clientes ({formatDate(dueDate)}). Son registros internos, no comprobantes del SRI.</p>
      <FormFooter onCancel={onClose} submitLabel="Generar facturas" disabled={invoices.length === 0} />
    </form>
  </FormDialog>;
}

/** Factura suelta: instalación, equipo u otro cargo fuera de la mensualidad. */
export function InvoiceForm({ customerId, onClose }: { customerId?: string; onClose: () => void }) {
  const { customers } = useAppData();
  const [owner, setOwner] = useState(customerId ?? customers[0]?.id ?? '');
  const [concept, setConcept] = useState('');
  const [amount, setAmount] = useState('');
  const [dueDate, setDueDate] = useState(localDateInput(addDays(new Date(), 5)));

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = Number(amount);
    if (!owner || !concept.trim() || !Number.isFinite(value) || value <= 0) return;
    saveInvoice({ id: newId('F'), customerId: owner, period: localDateInput().slice(0, 7), concept: concept.trim(), amount: value, status: 'pendiente', dueDate });
    notify(`Factura de ${money(value)} creada`);
    onClose();
  }

  return <FormDialog title="Nueva factura" subtitle="Para cargos aparte de la mensualidad." onClose={onClose}>
    <form className="record-form" onSubmit={submit}>
      <label>Cliente<select required disabled={Boolean(customerId)} value={owner} onChange={event => setOwner(event.target.value)}>
        {customers.map(customer => <option key={customer.id} value={customer.id}>{customer.code} · {customer.name}</option>)}
      </select></label>
      <label>Concepto<input required maxLength={80} value={concept} onChange={event => setConcept(event.target.value)} placeholder="Ej. Instalación de fibra" data-autofocus /></label>
      <div className="form-grid">
        <label>Monto (USD)<input required type="number" min="0.01" step="0.01" value={amount} onChange={event => setAmount(event.target.value)} /></label>
        <label>Fecha límite de pago<input required type="date" value={dueDate} onChange={event => setDueDate(event.target.value)} /></label>
      </div>
      <FormFooter onCancel={onClose} submitLabel="Crear factura" disabled={customers.length === 0} />
    </form>
  </FormDialog>;
}

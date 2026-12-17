import { useState } from 'react';
import { customersApi, invoicesApi, paymentsApi } from '@/api/resources';
import { useApi } from '@/api/useApi';
import { FormDialog, parseNumber } from '@/components/FormDialog';
import { Field } from '@/components/FormField';
import { Modal } from '@/components/overlays';
import { notify } from '@/components/Toast';
import { Segmented } from '@/components/ui';
import { billingMonths, currentPeriod, formatPeriod, localDateInput, money } from '@/lib/format';
import type { Customer, PaymentMethod } from '@/types';

type Payer = Pick<Customer, 'id' | 'name' | 'balance'>;

/** Pago total o parcial. El servidor lo aplica a las facturas más antiguas primero. */
export function PaymentForm({ customer, onClose, onSaved }: { customer?: Payer; onClose: () => void; onSaved: () => void }) {
  const { data: customers } = useApi(() => customer ? Promise.resolve([]) : customersApi.list(), []);
  const debtors: Payer[] = customer ? [customer] : (customers ?? []).filter(item => item.balance > 0);
  const [customerId, setCustomerId] = useState(customer?.id ?? '');
  const [amount, setAmount] = useState(customer ? customer.balance.toFixed(2) : '');
  const [method, setMethod] = useState<PaymentMethod>('efectivo');
  const [date, setDate] = useState(localDateInput());
  // Fijo mientras la ventana está abierta: si se reintenta tras un corte de red, no se registra dos veces.
  const [receiptId] = useState(() => crypto.randomUUID());
  const [reactivating, setReactivating] = useState(false);
  const selected = debtors.find(item => item.id === customerId);
  const value = parseNumber(amount);

  function choose(id: string) {
    setCustomerId(id);
    setAmount(debtors.find(item => item.id === id)?.balance.toFixed(2) ?? '');
  }

  async function save() {
    const result = await paymentsApi.create({ id: receiptId, customerId, amount: value, method, date });
    notify(result.balance > 0 ? `Pago de ${money(result.amount)} registrado. Saldo: ${money(result.balance)}` : `Pago de ${money(result.amount)} registrado. Está al día.`);
    onSaved();
    // Pagó todo y sigue cortado: se ofrece reactivarlo sin salir de aquí.
    if (result.customerStatus === 'cortado' && result.balance === 0) { setReactivating(true); return false; }
  }

  if (reactivating && selected) return <StatusForm customer={{ id: selected.id, name: selected.name, status: 'cortado' }} subtitle="Pagó todo lo que debía." onClose={onClose} onSaved={onSaved} />;

  if (!customer && customers && !debtors.length) return <Modal title="Registrar pago" onClose={onClose} size="sm">
    <p className="muted">Ningún cliente tiene facturas por pagar. Genera primero las facturas del mes o agrega un cobro desde la ficha del cliente.</p>
  </Modal>;

  return <FormDialog title="Registrar pago" subtitle={customer?.name} submitLabel="Registrar pago" size="sm" onSubmit={save} onClose={onClose}>
    {fields => <>
      {!customer && <Field label="Cliente" error={fields.customerId}>
        <select value={customerId} onChange={event => choose(event.target.value)}>
          <option value="">Elige un cliente…</option>
          {debtors.map(item => <option key={item.id} value={item.id}>{item.name} · debe {money(item.balance)}</option>)}
        </select>
      </Field>}
      <Field label="Monto" error={fields.amount} hint={selected && (value < selected.balance && value > 0 ? `Abono parcial: quedará debiendo ${money(selected.balance - value)}.` : `Debe ${money(selected.balance)} en total.`)}>
        <input className="input-amount" inputMode="decimal" value={amount} onChange={event => setAmount(event.target.value)} placeholder="0.00" />
      </Field>
      <div>
        <div className="field-label">Forma de pago</div>
        <Segmented label="Forma de pago" value={method} onChange={setMethod} options={[{ value: 'efectivo', label: 'Efectivo' }, { value: 'transferencia', label: 'Transferencia' }]} />
      </div>
      <Field label="Fecha" error={fields.date}><input type="date" max={localDateInput()} value={date} onChange={event => setDate(event.target.value)} /></Field>
    </>}
  </FormDialog>;
}

/** Marca el corte o la reactivación. Solo lo anota: el equipo de red se cambia aparte. */
export function StatusForm({ customer, subtitle, onClose, onSaved }: { customer: Pick<Customer, 'id' | 'name' | 'status'>; subtitle?: string; onClose: () => void; onSaved: () => void }) {
  const cutting = customer.status === 'activo';
  async function save() {
    await customersApi.update(customer.id, { status: cutting ? 'cortado' : 'activo' });
    notify(cutting ? `${customer.name} quedó como cortado` : `${customer.name} está activo otra vez`);
    onSaved();
  }
  return <FormDialog title={cutting ? `Marcar corte a ${customer.name}` : `Reactivar a ${customer.name}`} subtitle={subtitle} submitLabel={cutting ? 'Marcar corte' : 'Reactivar'} danger={cutting} size="sm" onSubmit={save} onClose={onClose}>
    {() => <p className="muted dialog-text">{cutting
      ? 'Deja de facturarse cada mes y conserva su deuda. ISP Cloud no está conectado a tus equipos: suspende también el servicio en tu router u OLT.'
      : 'Vuelve a facturarse cada mes. Recuerda habilitar también el servicio en tu router u OLT.'}</p>}
  </FormDialog>;
}

/** Cobro aparte de la mensualidad: instalación, equipo… */
export function ChargeForm({ customer, onClose, onSaved }: { customer: Pick<Customer, 'id' | 'name'>; onClose: () => void; onSaved: () => void }) {
  const [concept, setConcept] = useState('');
  const [amount, setAmount] = useState('');
  const [dueDate, setDueDate] = useState(localDateInput());
  async function save() {
    await invoicesApi.create({ customerId: customer.id, concept, amount: parseNumber(amount), dueDate });
    notify('Cobro agregado');
    onSaved();
  }
  return <FormDialog title="Agregar cobro" subtitle={customer.name} submitLabel="Agregar" size="sm" onSubmit={save} onClose={onClose}>
    {fields => <>
      <Field label="Motivo" error={fields.concept}><input value={concept} onChange={event => setConcept(event.target.value)} placeholder="Instalación, router, visita…" maxLength={80} /></Field>
      <div className="form-grid">
        <Field label="Monto" error={fields.amount}><input inputMode="decimal" value={amount} onChange={event => setAmount(event.target.value)} placeholder="0.00" /></Field>
        <Field label="Vence" error={fields.dueDate}><input type="date" value={dueDate} onChange={event => setDueDate(event.target.value)} /></Field>
      </div>
    </>}
  </FormDialog>;
}

/** Muestra cuántas facturas se van a crear antes de hacerlo. Repetirlo no duplica. */
export function MonthlyInvoicesForm({ onClose, onSaved }: { onClose: () => void; onSaved: (period: string) => void }) {
  const [period, setPeriod] = useState(currentPeriod());
  const { data, error, loading } = useApi(() => invoicesApi.previewMonthly(period), [period]);
  const preview = data?.period === period && !loading ? data : null;
  async function save() {
    const result = await invoicesApi.generateMonthly(period);
    notify(`${result.count} ${result.count === 1 ? 'factura generada' : 'facturas generadas'}`);
    onSaved(period);
  }
  return <FormDialog title="Generar facturas del mes" submitLabel={preview?.count ? `Generar ${preview.count}` : 'Generar'} disabled={!preview?.count} size="sm" onSubmit={save} onClose={onClose}>
    {fields => <>
      <Field label="Mes" error={fields.period}>
        <select value={period} onChange={event => setPeriod(event.target.value)}>{billingMonths(3).map(month => <option key={month} value={month}>{formatPeriod(month)}</option>)}</select>
      </Field>
      <div className="preview" role="status">
        {error ? <p className="late-text">{error.message}</p> : !preview ? <p className="muted">Calculando…</p> : <>
          <strong>{preview.count ? `${preview.count} ${preview.count === 1 ? 'factura' : 'facturas'} por ${money(preview.total)}` : 'No hay facturas por generar'}</strong>
          <ul>
            <li>Una por cada cliente activo con plan; vence su día de corte.</li>
            {preview.alreadyBilled > 0 && <li>{preview.alreadyBilled} {preview.alreadyBilled === 1 ? 'cliente ya tiene' : 'clientes ya tienen'} la factura de este mes: no se repite.</li>}
            {preview.withoutPlan > 0 && <li>{preview.withoutPlan} {preview.withoutPlan === 1 ? 'cliente activo no tiene' : 'clientes activos no tienen'} plan con precio.</li>}
          </ul>
        </>}
      </div>
    </>}
  </FormDialog>;
}

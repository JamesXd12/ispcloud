import { useState, type FormEvent } from 'react';
import { FormDialog, FormFooter } from '@/components/RecordForms';
import { notify } from '@/components/Toast';
import { expenseCategory, movementKind } from '@/lib/labels';
import { localDateInput, money } from '@/lib/format';
import { paymentMethods } from '@/lib/finance';
import { getCurrentUserName, newId, saveCashClosure, saveExpense } from '@/lib/repository';
import type { CashClosure, ExpenseCategory, FinancialExpense, MovementKind, PaymentMethod } from '@/types';

const categoriesFor = (kind: MovementKind) => (Object.keys(expenseCategory) as ExpenseCategory[]).filter(key => expenseCategory[key].kind === kind);

/** Registra un ingreso extra (instalación, venta de equipos) o un gasto. Los pagos de facturas se registran en Cobros. */
export function MovementForm({ movement, initialKind = 'egreso', onClose }: { movement?: FinancialExpense; initialKind?: MovementKind; onClose: () => void }) {
  const [kind, setKind] = useState<MovementKind>(movement ? movementKind(movement) : initialKind);
  const [date, setDate] = useState(movement?.date ?? localDateInput());
  const [category, setCategory] = useState<ExpenseCategory>(movement?.category ?? categoriesFor(initialKind)[0]);
  const [description, setDescription] = useState(movement?.description ?? '');
  const [amount, setAmount] = useState(movement ? String(movement.amount) : '');
  const [method, setMethod] = useState<PaymentMethod>(movement?.method ?? 'Efectivo');
  const [reference, setReference] = useState(movement?.reference ?? '');
  const [error, setError] = useState('');
  const income = kind === 'ingreso';

  function changeKind(next: MovementKind) {
    setKind(next);
    if (expenseCategory[category].kind !== next) setCategory(categoriesFor(next)[0]);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) { setError('El monto debe ser mayor a cero.'); return; }
    saveExpense({ id: movement?.id ?? newId(income ? 'in' : 'eg'), kind, date, category, description: description.trim(), amount: value, method,
      reference: reference.trim() || undefined, responsible: movement?.responsible ?? getCurrentUserName() });
    notify(movement ? 'Movimiento actualizado' : income ? `Ingreso de ${money(value)} registrado` : `Gasto de ${money(value)} registrado`);
    onClose();
  }

  return <FormDialog title={movement ? 'Editar movimiento' : 'Registrar movimiento'} onClose={onClose}>
    <form className="record-form" onSubmit={submit}>
      <div className="kind-toggle" role="radiogroup" aria-label="Tipo de movimiento">
        <button type="button" role="radio" aria-checked={!income} className={!income ? 'active egreso' : ''} onClick={() => changeKind('egreso')}>Gasto</button>
        <button type="button" role="radio" aria-checked={income} className={income ? 'active ingreso' : ''} onClick={() => changeKind('ingreso')}>Otro ingreso</button>
      </div>
      {income && <p className="form-hint"><span>Para pagos de mensualidad usa <b>Cobros</b>; aquí van instalaciones, venta de equipos y otros ingresos.</span></p>}
      <div className="form-grid">
        <label>Monto (USD)<input type="number" required min="0.01" step="0.01" value={amount} onChange={event => setAmount(event.target.value)} data-autofocus /></label>
        <label>Forma de pago<select value={method} onChange={event => setMethod(event.target.value as PaymentMethod)}>{paymentMethods.map(item => <option key={item}>{item}</option>)}</select></label>
      </div>
      <label>Concepto<input required maxLength={120} value={description} onChange={event => setDescription(event.target.value)} placeholder={income ? 'Ej. Instalación cliente nuevo' : 'Ej. Combustible para visitas técnicas'} /></label>
      <div className="form-grid">
        <label>Categoría<select value={category} onChange={event => setCategory(event.target.value as ExpenseCategory)}>{categoriesFor(kind).map(key => <option key={key} value={key}>{expenseCategory[key].label}</option>)}</select></label>
        <label>Fecha<input type="date" required value={date} onChange={event => setDate(event.target.value)} /></label>
      </div>
      <label>Referencia <span className="optional">opcional</span><input value={reference} onChange={event => setReference(event.target.value)} placeholder="N.º de factura, proveedor o nota" /></label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <FormFooter onCancel={onClose} submitLabel={movement ? 'Guardar cambios' : income ? 'Registrar ingreso' : 'Registrar gasto'} />
    </form>
  </FormDialog>;
}

export function CashClosureForm({ date, closure, defaultOpeningCash = 0, cashIncome, cashExpenses, onClose }: {
  date: string; closure?: CashClosure; defaultOpeningCash?: number; cashIncome: number; cashExpenses: number; onClose: () => void;
}) {
  const [openingCash, setOpeningCash] = useState(String(closure?.openingCash ?? defaultOpeningCash));
  const [countedCash, setCountedCash] = useState(closure ? String(closure.countedCash) : '');
  const [note, setNote] = useState(closure?.note ?? '');
  const expected = Number(openingCash || 0) + cashIncome - cashExpenses;
  const difference = countedCash === '' ? null : Number(countedCash) - expected;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const opening = Number(openingCash); const counted = Number(countedCash);
    if (!Number.isFinite(opening) || opening < 0 || !Number.isFinite(counted) || counted < 0) return;
    saveCashClosure({ id: closure?.id ?? newId('caja'), date, openingCash: opening, countedCash: counted, note: note.trim() || undefined });
    const diff = counted - expected;
    notify(Math.abs(diff) < 0.005 ? 'Caja cerrada: cuadra exacto' : `Caja cerrada con ${diff > 0 ? 'sobrante' : 'faltante'} de ${money(Math.abs(diff))}`, Math.abs(diff) < 0.005 ? 'ok' : 'bad');
    onClose();
  }

  return <FormDialog title={closure ? 'Actualizar cierre de caja' : 'Cerrar caja'} subtitle={new Date(`${date}T00:00:00`).toLocaleDateString('es-EC', { weekday: 'long', day: 'numeric', month: 'long' })} onClose={onClose}>
    <form className="record-form" onSubmit={submit}>
      <div className="cash-expected"><span>Debería haber en caja</span><strong>{money(expected)}</strong><small>Fondo {money(Number(openingCash || 0))} + entradas {money(cashIncome)} − salidas {money(cashExpenses)}</small></div>
      <label>¿Cuánto efectivo contaste? (USD)<input required type="number" min="0" step="0.01" value={countedCash} onChange={event => setCountedCash(event.target.value)} data-autofocus /></label>
      {difference !== null && Number.isFinite(difference) && <p className={`cash-result ${Math.abs(difference) < 0.005 ? 'ok' : difference > 0 ? 'warn' : 'bad'}`}>
        {Math.abs(difference) < 0.005 ? 'La caja cuadra exacto.' : `${difference > 0 ? 'Sobran' : 'Faltan'} ${money(Math.abs(difference))}.`}
      </p>}
      <details className="form-more"><summary>Ajustar fondo inicial</summary>
        <label>Fondo inicial (USD)<input required type="number" min="0" step="0.01" value={openingCash} onChange={event => setOpeningCash(event.target.value)} /></label>
      </details>
      <label>Nota <span className="optional">opcional</span><textarea rows={2} maxLength={240} value={note} onChange={event => setNote(event.target.value)} placeholder="Ej. Se pagó al técnico en efectivo" /></label>
      <FormFooter onCancel={onClose} submitLabel={closure ? 'Guardar cierre' : 'Cerrar caja'} />
    </form>
  </FormDialog>;
}

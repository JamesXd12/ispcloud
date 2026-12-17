import { useState, type FormEvent } from 'react';
import { Icon } from '@/components/Icon';
import { Modal } from '@/components/overlays';
import { isNetworkConnected } from '@/integrations';
import { notify } from '@/components/Toast';
import { changeServiceState, reconnectionReasons, suspensionReasons } from '@/lib/cutActions';
import { useAccounts } from '@/lib/insights';
import { localDateInput, money } from '@/lib/format';
import { getCurrentUserName, newId, saveTask } from '@/lib/repository';
import type { CutEventType } from '@/types';

/** Confirma una suspensión o reconexión, con motivo y opción de crear la tarea de campo. */
export function CutDialog({ customerId, type, onClose }: { customerId: string; type: CutEventType; onClose: () => void }) {
  const account = useAccounts().find(item => item.customer.id === customerId);
  const suspend = type === 'suspension';
  const reasons = suspend ? suspensionReasons : reconnectionReasons;
  const [reason, setReason] = useState(reasons[0]);
  const [note, setNote] = useState('');
  const [fieldTask, setFieldTask] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!account) return null;
  const { customer, debt, services } = account;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    const result = await changeServiceState(customerId, type, reason, note);
    setBusy(false);
    if (!result.ok) { notify(result.message, 'bad'); return; }
    if (fieldTask) saveTask({
      id: newId('t'), title: suspend ? `Corte en campo · ${customer.name}` : `Reconexión en campo · ${customer.name}`,
      description: `${reason}${note ? ` — ${note}` : ''}`, category: suspend ? 'corte' : 'reconexion', status: 'pendiente',
      priority: 'media', dueDate: localDateInput(), customerId, assignee: getCurrentUserName(),
    });
    notify(result.message);
    onClose();
  }

  return <Modal title={suspend ? 'Suspender servicio' : 'Reconectar servicio'} subtitle={`${customer.code} · ${customer.name}`} onClose={onClose} size="sm">
    <form className="record-form" onSubmit={submit}>
      <div className={`cut-summary ${suspend ? 'bad' : 'ok'}`}>
        <Icon name={suspend ? 'power' : 'plug'} size={20} />
        <div>
          <strong>{suspend ? 'El cliente quedará suspendido' : 'El cliente volverá a estar activo'}</strong>
          <span>{services.length ? services.map(service => `${service.type} · ${service.ip}`).join(' / ') : 'Sin conexiones registradas'}</span>
        </div>
        <span className="cut-debt">Saldo<b>{money(debt)}</b></span>
      </div>
      {!suspend && debt > 0 && <p className="form-hint warn"><Icon name="alert" size={15} /> El cliente aún mantiene saldo pendiente.</p>}
      <label>Motivo<select value={reason} onChange={event => setReason(event.target.value)}>{reasons.map(item => <option key={item}>{item}</option>)}</select></label>
      <label>Nota <span className="optional">opcional</span><textarea rows={2} maxLength={200} value={note} onChange={event => setNote(event.target.value)} placeholder="Ej. Se notificó por WhatsApp" /></label>
      <label className="check-row"><input type="checkbox" checked={fieldTask} onChange={event => setFieldTask(event.target.checked)} />Crear tarea para hacerlo en campo hoy</label>
      {!isNetworkConnected() && <p className="form-hint warn"><Icon name="alert" size={15} /> La red aún no está conectada: el cambio se registra en ISP Cloud y debes aplicarlo en el MikroTik / OLT.</p>}
      <footer className="form-footer">
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>Cancelar</button>
        <button className={`btn ${suspend ? 'btn-danger' : 'btn-primary'}`} type="submit" disabled={busy}>
          {busy ? <span className="spinner" /> : <Icon name={suspend ? 'power' : 'plug'} size={16} />}{busy ? 'Aplicando…' : suspend ? 'Suspender' : 'Reconectar'}
        </button>
      </footer>
    </form>
  </Modal>;
}

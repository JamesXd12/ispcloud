import { useState } from 'react';
import { ApiError } from '@/api/client';
import { plansApi } from '@/api/resources';
import { useApi } from '@/api/useApi';
import { FormDialog, parseNumber } from '@/components/FormDialog';
import { Field } from '@/components/FormField';
import { Icon } from '@/components/Icon';
import { LoadState } from '@/components/LoadState';
import { ConfirmDialog } from '@/components/overlays';
import { notify } from '@/components/Toast';
import { EmptyState } from '@/components/ui';
import { money } from '@/lib/format';
import type { Plan } from '@/types';

export function PlansSection() {
  const { data: plans, error, reload } = useApi(() => plansApi.list(), []);
  const [editing, setEditing] = useState<Plan | 'new' | null>(null);
  const [removing, setRemoving] = useState<Plan | null>(null);

  async function remove(plan: Plan) {
    try { await plansApi.remove(plan.id); notify('Plan eliminado'); void reload(); } catch (caught) { notify(caught instanceof ApiError ? caught.message : 'No se pudo eliminar.', 'bad'); }
  }

  return <>
    <div className="section-head">
      <p className="muted small">Cada cliente tiene un plan; su precio es lo que se factura cada mes.</p>
      <button className="btn btn-primary btn-sm" onClick={() => setEditing('new')}><Icon name="plus" size={15} />Nuevo plan</button>
    </div>
    {!plans ? <LoadState error={error} onRetry={reload} /> : !plans.length ? <EmptyState icon="layers" title="Aún no hay planes" text="Crea el primero para poder facturar a tus clientes." /> :
      <div className="list-card"><ul className="record-list">{plans.map(plan => <li key={plan.id} className="record">
        <div className="record-main"><strong>{plan.name}</strong><span>{plan.downMbps} Mbps de bajada · {plan.upMbps} Mbps de subida · {plan.customers} {plan.customers === 1 ? 'cliente' : 'clientes'}</span></div>
        <div className="record-amount"><b>{money(plan.price)}</b><span>al mes</span></div>
        <div className="record-actions">
          <button className="btn btn-ghost btn-icon btn-sm" onClick={() => setEditing(plan)} aria-label={`Editar ${plan.name}`}><Icon name="edit" size={16} /></button>
          {plan.customers === 0 && <button className="btn btn-ghost btn-icon btn-sm" onClick={() => setRemoving(plan)} aria-label={`Eliminar ${plan.name}`}><Icon name="trash" size={16} /></button>}
        </div>
      </li>)}</ul></div>}
    {editing && <PlanForm plan={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} onSaved={() => void reload()} />}
    {removing && <ConfirmDialog title="Eliminar plan" text={<>Se eliminará «{removing.name}». No se puede deshacer.</>} onClose={() => setRemoving(null)} onConfirm={() => void remove(removing)} />}
  </>;
}

function PlanForm({ plan, onClose, onSaved }: { plan?: Plan; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(plan?.name ?? '');
  const [down, setDown] = useState(plan ? String(plan.downMbps) : '');
  const [up, setUp] = useState(plan ? String(plan.upMbps) : '');
  const [price, setPrice] = useState(plan ? plan.price.toFixed(2) : '');
  async function save() {
    const input = { name, downMbps: parseNumber(down), upMbps: parseNumber(up), price: parseNumber(price) };
    if (plan) await plansApi.update(plan.id, input); else await plansApi.create(input);
    notify(plan ? 'Plan actualizado' : 'Plan creado');
    onSaved();
  }
  return <FormDialog title={plan ? 'Editar plan' : 'Nuevo plan'} submitLabel={plan ? 'Guardar' : 'Crear plan'} size="sm" onSubmit={save} onClose={onClose}>
    {fields => <>
      <Field label="Nombre" error={fields.name}><input value={name} onChange={event => setName(event.target.value)} placeholder="Hogar 100" maxLength={60} autoComplete="off" /></Field>
      <div className="form-grid">
        <Field label="Bajada (Mbps)" error={fields.downMbps}><input inputMode="decimal" value={down} onChange={event => setDown(event.target.value)} /></Field>
        <Field label="Subida (Mbps)" error={fields.upMbps}><input inputMode="decimal" value={up} onChange={event => setUp(event.target.value)} /></Field>
      </div>
      <Field label="Precio mensual" error={fields.price} hint={plan ? 'El cambio se aplica a las próximas facturas, no a las ya generadas.' : undefined}><input inputMode="decimal" value={price} onChange={event => setPrice(event.target.value)} placeholder="0.00" /></Field>
    </>}
  </FormDialog>;
}

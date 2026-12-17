import { useState, type FormEvent } from 'react';
import { Modal } from '@/components/overlays';
import { Icon } from '@/components/Icon';
import { DataTable, PageHeader } from '@/components/ui';
import { money } from '@/lib/format';
import { newId, savePlan } from '@/lib/repository';
import { notify } from '@/components/Toast';
import { useAppData } from '@/lib/useAppData';
import type { Plan } from '@/types';

export default function PlansPage() {
  const { plans, customers } = useAppData();
  const [editing, setEditing] = useState<Plan | null | false>(false);
  const subscribers = (plan: Plan) => customers.filter(customer => customer.planId === plan.id && customer.status === 'activo').length;
  return <>
    <PageHeader title="Planes" note="Catálogo de velocidades y precios."
      actions={<button data-write className="btn btn-primary" onClick={() => setEditing(null)}><Icon name="plus" size={16} />Nuevo plan</button>} />
    <DataTable<Plan> rows={plans} columns={[
      { header: 'Plan', sortValue: plan => plan.name, render: plan => <strong>{plan.name}</strong> },
      { header: 'Velocidad', sortValue: plan => plan.downMbps, render: plan => <div className="speed"><span>↓ {plan.downMbps} Mbps</span><span>↑ {plan.upMbps} Mbps</span></div> },
      { header: 'Clientes activos', align: 'right', sortValue: subscribers, render: subscribers },
      { header: 'Ingreso mensual', align: 'right', sortValue: plan => subscribers(plan) * plan.price, render: plan => money(subscribers(plan) * plan.price) },
      { header: 'Precio', align: 'right', sortValue: plan => plan.price, render: plan => <span className="amount">{money(plan.price)}</span> },
      { header: '', render: plan => <button data-write className="btn btn-ghost btn-sm" onClick={() => setEditing(plan)}><Icon name="edit" size={14} />Editar</button> },
    ]} />
    {editing !== false && <PlanEditor plan={editing ?? undefined} onClose={() => setEditing(false)} />}
  </>;
}

function PlanEditor({ plan, onClose }: { plan?: Plan; onClose: () => void }) {
  const [name, setName] = useState(plan?.name ?? '');
  const [down, setDown] = useState(String(plan?.downMbps ?? ''));
  const [up, setUp] = useState(String(plan?.upMbps ?? ''));
  const [price, setPrice] = useState(String(plan?.price ?? ''));
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const downMbps = Number(down); const upMbps = Number(up); const amount = Number(price);
    if (!name.trim() || downMbps <= 0 || upMbps <= 0 || amount < 0 || !Number.isFinite(amount)) return;
    savePlan({ id: plan?.id ?? newId('plan'), name: name.trim(), downMbps, upMbps, price: amount });
    notify(plan ? 'Plan actualizado' : 'Plan creado');
    onClose();
  }
  return <Modal title={plan ? 'Editar plan' : 'Nuevo plan'} onClose={onClose} size="sm">
    <form className="record-form" onSubmit={submit}>
      <label>Nombre<input required maxLength={80} value={name} onChange={event => setName(event.target.value)} placeholder="Hogar 100" /></label>
      <div className="form-grid">
        <label>Descarga (Mbps)<input required type="number" min="1" value={down} onChange={event => setDown(event.target.value)} /></label>
        <label>Subida (Mbps)<input required type="number" min="1" value={up} onChange={event => setUp(event.target.value)} /></label>
      </div>
      <label>Precio mensual (USD)<input required type="number" min="0" step="0.01" value={price} onChange={event => setPrice(event.target.value)} /></label>
      <footer className="form-footer"><button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button><button className="btn btn-primary">Guardar plan</button></footer>
    </form>
  </Modal>;
}

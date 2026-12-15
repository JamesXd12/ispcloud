import { DataTable, PageHeader } from '@/components/ui';
import { money } from '@/lib/format';
import { useAppData } from '@/lib/useAppData';
import type { Plan } from '@/types';

export default function PlansPage() {
  const { plans, customers } = useAppData();
  const subscribers = (plan: Plan) => customers.filter(customer => customer.planId === plan.id && customer.status === 'activo').length;
  return <>
    <PageHeader title="Planes" note="Catálogo de velocidades y precios." />
    <DataTable<Plan> rows={plans} columns={[
      { header: 'Plan', sortValue: plan => plan.name, render: plan => <strong>{plan.name}</strong> },
      { header: 'Velocidad', sortValue: plan => plan.downMbps, render: plan => <div className="speed"><span>↓ {plan.downMbps} Mbps</span><span>↑ {plan.upMbps} Mbps</span></div> },
      { header: 'Clientes activos', align: 'right', sortValue: subscribers, render: subscribers },
      { header: 'Ingreso mensual', align: 'right', sortValue: plan => subscribers(plan) * plan.price, render: plan => money(subscribers(plan) * plan.price) },
      { header: 'Precio', align: 'right', sortValue: plan => plan.price, render: plan => <span className="amount">{money(plan.price)}</span> },
    ]} />
  </>;
}

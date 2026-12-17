import { useState } from 'react';
import { Link } from 'react-router-dom';
import { dashboardApi } from '@/api/resources';
import { useApi } from '@/api/useApi';
import { MonthlyInvoicesForm, PaymentForm } from '@/components/BillingForms';
import { CustomerForm } from '@/components/CustomerForm';
import { CustomerRow } from '@/components/CustomerRow';
import { Icon, type IconName } from '@/components/Icon';
import { LoadState } from '@/components/LoadState';
import { TaskForm, TaskList } from '@/components/TaskList';
import { EmptyState, PageHeader, Panel } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { currentPeriod, formatPeriod, money } from '@/lib/format';
import type { Tone } from '@/lib/labels';
import type { Customer, Dashboard } from '@/types';

type Dialog = 'payment' | 'customer' | 'task' | 'invoices' | null;

/** Lo que hay que saber y hacer hoy. */
export default function OverviewPage() {
  const { data, error, reload } = useApi(() => dashboardApi.get(), [], { refreshMs: 60_000 });
  const [dialog, setDialog] = useState<Dialog>(null);
  const [paying, setPaying] = useState<Customer | null>(null);
  const close = () => setDialog(null);

  return <>
    <PageHeader title="Resumen" note={<span className="capitalize">{new Date().toLocaleDateString('es-EC', { weekday: 'long', day: 'numeric', month: 'long' })}</span>} actions={<>
      <button data-write className="btn btn-secondary" onClick={() => setDialog('customer')}><Icon name="plus" size={16} />Cliente</button>
      <button data-write className="btn btn-secondary" onClick={() => setDialog('task')}><Icon name="plus" size={16} />Tarea</button>
      <button data-write className="btn btn-primary" onClick={() => setDialog('payment')}><Icon name="wallet" size={16} />Registrar pago</button>
    </>} />
    {!data ? <LoadState error={error} onRetry={reload} /> : <>
      <div className="stat-grid">
        <Stat to="/admin/clientes?ver=activo" icon="users" tone="ok" label="Clientes activos" value={data.activeCustomers} note={<>{data.cutCustomers} {data.cutCustomers === 1 ? 'cortado' : 'cortados'}</>} />
        <Stat to="/admin/cobranza?ver=pagos" icon="wallet" tone="ok" label="Cobrado hoy" value={money(data.collectedToday)} note={<>{money(data.collectedMonth)} este mes</>} />
        <Stat to="/admin/cobranza" icon="alert" tone={data.overdueInvoices ? 'bad' : 'neutral'} label="Facturas vencidas" value={data.overdueInvoices} note={data.overdueInvoices ? <>{money(data.overdueTotal)} por cobrar</> : 'Sin atrasos'} />
        <Stat to="/admin/tareas" icon="calendar" tone={data.openTasks ? 'info' : 'neutral'} label="Tareas pendientes" value={data.openTasks} note="Instalaciones y soportes" />
      </div>
      <FirstSteps data={data} open={setDialog} />
      <div className="two-columns">
        <Panel title="Deben hace más tiempo" icon="alert" action={<Link className="panel-link" to="/admin/cobranza">Ver todos<Icon name="chevronRight" size={14} /></Link>} flush>
          {data.debtors.length ? <ul className="record-list">{data.debtors.map(customer => <CustomerRow key={customer.id} customer={customer} actions={
            <button data-write className="btn btn-secondary btn-sm" onClick={() => setPaying(customer)}><Icon name="wallet" size={15} />Cobrar</button>} />)}</ul>
            : <EmptyState title="Sin deudas vencidas" />}
        </Panel>
        <Panel title="Próximas tareas" icon="calendar" action={<Link className="panel-link" to="/admin/tareas">Ver todas<Icon name="chevronRight" size={14} /></Link>} flush>
          {data.nextTasks.length ? <TaskList tasks={data.nextTasks} onChanged={() => void reload()} /> : <EmptyState title="Sin tareas pendientes" />}
        </Panel>
      </div>
    </>}
    {dialog === 'customer' && <CustomerForm onClose={close} onSaved={() => void reload()} />}
    {dialog === 'task' && <TaskForm onClose={close} onSaved={() => void reload()} />}
    {dialog === 'payment' && <PaymentForm onClose={close} onSaved={() => void reload()} />}
    {dialog === 'invoices' && <MonthlyInvoicesForm onClose={close} onSaved={() => void reload()} />}
    {paying && <PaymentForm customer={paying} onClose={() => setPaying(null)} onSaved={() => void reload()} />}
  </>;
}

function Stat({ to, icon, tone, label, value, note }: { to: string; icon: IconName; tone: Tone; label: string; value: React.ReactNode; note: React.ReactNode }) {
  return <Link to={to} className={`stat tone-${tone}`}>
    <span className="stat-label"><Icon name={icon} size={16} />{label}</span>
    <strong>{value}</strong>
    <span className="stat-note">{note}</span>
  </Link>;
}

/** Guía para una empresa nueva: desaparece cuando ya facturó. */
function FirstSteps({ data, open }: { data: Dashboard; open: (dialog: Dialog) => void }) {
  const { can } = useAuth();
  const hasCustomers = data.activeCustomers + data.cutCustomers > 0;
  if (data.hasInvoices || !can('operador')) return null;
  const steps = [
    { done: data.hasPlans, text: 'Crea tus planes con su velocidad y precio', action: can('admin') ? <Link className="btn btn-secondary btn-sm" to="/admin/configuracion">Crear plan</Link> : <span className="muted small">Lo hace un administrador</span> },
    { done: hasCustomers, text: 'Registra a tus clientes o impórtalos desde Excel', action: <button className="btn btn-secondary btn-sm" onClick={() => open('customer')}>Nuevo cliente</button> },
    { done: data.hasInvoices, text: `Genera las facturas de ${formatPeriod(currentPeriod())}`, action: <button className="btn btn-secondary btn-sm" onClick={() => open('invoices')}>Generar</button> },
  ];
  const current = steps.findIndex(step => !step.done);
  return <Panel title="Primeros pasos" icon="play" className="first-steps">
    <ol>{steps.map((step, index) => <li key={step.text} className={step.done ? 'done' : undefined}>
      <span className="step-mark">{step.done ? <Icon name="check" size={14} /> : index + 1}</span><span>{step.text}</span>{index === current && step.action}
    </li>)}</ol>
  </Panel>;
}

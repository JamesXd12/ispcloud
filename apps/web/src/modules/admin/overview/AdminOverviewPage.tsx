import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CutDialog } from '@/components/CutDialog';
import { Icon, type IconName } from '@/components/Icon';
import { CustomerForm } from '@/components/RecordForms';
import { TaskForm } from '@/components/TaskBoard';
import { Avatar, EmptyState, PageHeader, Panel } from '@/components/ui';
import { FirstSteps } from '@/modules/admin/overview/FirstSteps';
import { useAccounts } from '@/lib/insights';
import { taskCategory } from '@/lib/labels';
import { formatDate, formatDateTime, localDateInput, money } from '@/lib/format';
import { saveTask } from '@/lib/repository';
import { useAppData } from '@/lib/useAppData';
import type { Tone } from '@/lib/labels';

function greeting() {
  const hour = new Date().getHours();
  return hour < 12 ? 'Buenos días' : hour < 19 ? 'Buenas tardes' : 'Buenas noches';
}

interface Kpi { label: string; value: number; tone: Tone; icon: IconName; to: string; hint?: string }

export default function DashboardPage() {
  const { tasks, customers, cutEvents, payments } = useAppData();
  const accounts = useAccounts();
  const [cutTarget, setCutTarget] = useState<string | null>(null);
  const [creating, setCreating] = useState<'task' | 'customer' | null>(null);
  const today = localDateInput();

  const active = accounts.filter(account => account.customer.status === 'activo').length;
  const suspended = accounts.filter(account => account.customer.status === 'suspendido').length;
  const pending = accounts.filter(account => account.customer.status === 'pendiente').length;
  const pendingCut = accounts.filter(account => account.pendingCut).sort((a, b) => b.daysOverdue - a.daysOverdue || b.debt - a.debt);
  const cutDueToday = accounts.filter(account => account.customer.status === 'activo' && account.debt > 0 && account.customer.nextCutDate === today).length;

  const agenda = tasks.filter(task => task.dueDate === today || (task.dueDate < today && task.status !== 'completada'))
    .sort((a, b) => (a.dueDate < today ? -1 : 0) - (b.dueDate < today ? -1 : 0) || (a.dueTime ?? '99').localeCompare(b.dueTime ?? '99'));
  const todayTasks = tasks.filter(task => task.dueDate === today);
  const doneToday = todayTasks.filter(task => task.status === 'completada').length;
  const overdueTasks = agenda.filter(task => task.dueDate < today).length;

  const kpis: Kpi[] = [
    { label: 'Clientes', value: customers.length, tone: 'neutral', icon: 'users', to: '/admin/clientes' },
    { label: 'Activos', value: active, tone: 'ok', icon: 'wifi', to: '/admin/clientes?estado=activo' },
    { label: 'Suspendidos', value: suspended, tone: 'bad', icon: 'wifiOff', to: '/admin/cortes?vista=suspendidos' },
  ];

  const nameOf = (id?: string) => customers.find(customer => customer.id === id)?.name;
  const activity = [
    ...cutEvents.map(event => ({ id: event.id, date: event.date, icon: (event.type === 'suspension' ? 'power' : 'plug') as IconName, tone: (event.type === 'suspension' ? 'bad' : 'ok') as Tone,
      text: <><b>{nameOf(event.customerId)}</b> {event.type === 'suspension' ? 'fue suspendido' : 'fue reconectado'}</>, meta: event.reason })),
    ...payments.map(payment => ({ id: payment.id, date: `${payment.date}T00:00`, icon: 'wallet' as IconName, tone: 'info' as Tone,
      text: <><b>{nameOf(payment.customerId)}</b> pagó {money(payment.amount)}</>, meta: payment.method })),
  ].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);

  const share = (value: number) => `${customers.length ? (value / customers.length) * 100 : 0}%`;

  return <>
    <PageHeader title={greeting()} note={<span className="capitalize">{formatDate(today, { weekday: 'long', day: 'numeric', month: 'long' })}</span>}
      actions={<>
        <button data-write className="btn btn-secondary" onClick={() => setCreating('customer')}><Icon name="plus" size={16} />Cliente</button>
        <button data-write className="btn btn-primary" onClick={() => setCreating('task')}><Icon name="plus" size={16} />Tarea</button>
      </>} />

    <FirstSteps />

    {(cutDueToday > 0 || overdueTasks > 0 || pendingCut.length > 0) && <div className="day-brief" role="note">
      <Icon name="alert" size={17} />
      <span><b>Para hoy:</b>{' '}
        {[pendingCut.length > 0 && `${pendingCut.length} clientes pendientes de corte`,
          cutDueToday > 0 && `${cutDueToday} llegan hoy a su fecha límite`,
          overdueTasks > 0 && `${overdueTasks} ${overdueTasks === 1 ? 'tarea atrasada' : 'tareas atrasadas'}`,
          `${todayTasks.length - doneToday} tareas por hacer`].filter(Boolean).join(' · ')}
      </span>
    </div>}

    <section className="kpi-panel" aria-label="Estado general de clientes">
      <div className="kpis">
        {kpis.map(kpi => <Link key={kpi.label} to={kpi.to} className={`kpi tone-${kpi.tone}`}>
          <span className="kpi-icon"><Icon name={kpi.icon} size={17} /></span>
          <span className="kpi-label">{kpi.label}</span>
          <span className="kpi-value">{kpi.value}{kpi.hint && <small>{kpi.hint}</small>}</span>
        </Link>)}
      </div>
      <div className="status-bar" aria-hidden="true">
        <span className="ok" style={{ width: share(active) }} /><span className="bad" style={{ width: share(suspended) }} /><span className="info" style={{ width: share(pending) }} />
      </div>
      <div className="status-legend">
        <span><i className="ok" />Activos {active}</span><span><i className="bad" />Suspendidos {suspended}</span><span><i className="info" />Pendientes de instalación {pending}</span>
      </div>
    </section>

    <div className="dash-grid">
      <Panel title="Agenda de hoy" icon="calendar" className="agenda-panel" action={<Link className="panel-link" to="/admin/tareas">Ver todas <Icon name="chevronRight" size={15} /></Link>}>
        <div className="progress-line">
          <div className="progress"><span style={{ width: `${todayTasks.length ? (doneToday / todayTasks.length) * 100 : 0}%` }} /></div>
          <span>{doneToday} de {todayTasks.length} completadas</span>
        </div>
        {agenda.length === 0 ? <EmptyState icon="calendar" title="Sin tareas para hoy" text="Agenda una instalación o visita técnica." /> :
          <ul className="agenda">
            {agenda.map(task => {
              const done = task.status === 'completada';
              const late = task.dueDate < today;
              return <li key={task.id} className={`${done ? 'done' : ''}${late ? ' late' : ''}`}>
                <button data-write="lock" className="check" aria-label={done ? 'Marcar como pendiente' : 'Marcar como completada'} aria-pressed={done}
                  onClick={() => saveTask({ ...task, status: done ? 'pendiente' : 'completada' })}>{done && <Icon name="check" size={13} />}</button>
                <span className="agenda-time">{late ? 'Atrasada' : task.dueTime ?? '—'}</span>
                <span className="cat-chip" title={taskCategory[task.category]?.label}><Icon name={taskCategory[task.category]?.icon ?? 'dots'} size={15} /></span>
                <div className="agenda-main">
                  <strong>{task.title}</strong>
                  <span>{taskCategory[task.category]?.label}{task.customerId ? ` · ${nameOf(task.customerId) ?? ''}` : ''}{task.assignee ? ` · ${task.assignee}` : ''}</span>
                </div>
                {task.status === 'en_progreso' && <span className="badge info"><span className="badge-dot" />En proceso</span>}
              </li>;
            })}
          </ul>}
      </Panel>

      <div className="dash-side">
        <Panel title="Pendientes de corte" icon="power" action={<Link className="panel-link" to="/admin/cortes">Gestionar <Icon name="chevronRight" size={15} /></Link>}>
          {pendingCut.length === 0 ? <EmptyState title="Todo al día" text="Ningún cliente activo con facturas vencidas." /> :
            <ul className="attention-list">
              {pendingCut.slice(0, 5).map(({ customer, debt, overdueInvoices, daysOverdue }) => <li key={customer.id}>
                <Avatar name={customer.name} tone="warn" />
                <Link to={`/admin/clientes?ver=${customer.id}`} className="attention-main">
                  <strong>{customer.name}</strong>
                  <span>{overdueInvoices} {overdueInvoices === 1 ? 'factura vencida' : 'facturas vencidas'}{daysOverdue ? ` · ${daysOverdue} días` : ''}</span>
                </Link>
                <span className="amount bad">{money(debt)}</span>
                <button data-write className="btn btn-ghost btn-sm danger-text" onClick={() => setCutTarget(customer.id)}>Suspender</button>
              </li>)}
            </ul>}
          {pendingCut.length > 5 && <p className="panel-foot">y {pendingCut.length - 5} más…</p>}
        </Panel>

        <Panel title="Actividad reciente" icon="history">
          {activity.length === 0 ? <EmptyState icon="history" title="Sin actividad" /> :
            <ul className="activity">
              {activity.map(item => <li key={item.id}>
                <span className={`activity-icon ${item.tone}`}><Icon name={item.icon} size={14} /></span>
                <div><p>{item.text}</p><span>{formatDateTime(item.date).replace(' · 00:00', '')} · {item.meta}</span></div>
              </li>)}
            </ul>}
        </Panel>
      </div>
    </div>

    {cutTarget && <CutDialog customerId={cutTarget} type="suspension" onClose={() => setCutTarget(null)} />}
    {creating === 'task' && <TaskForm onClose={() => setCreating(null)} />}
    {creating === 'customer' && <CustomerForm onClose={() => setCreating(null)} />}
  </>;
}

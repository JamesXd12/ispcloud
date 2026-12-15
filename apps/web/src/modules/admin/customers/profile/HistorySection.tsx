import { useState } from 'react';
import { Icon, type IconName } from '@/components/Icon';
import { EmptyState, Segmented } from '@/components/ui';
import { money, relativeDay } from '@/lib/format';
import { activityType, taskCategory, type Tone } from '@/lib/labels';
import { useAppData } from '@/lib/useAppData';

type Group = 'expediente' | 'cortes' | 'pagos' | 'tareas';
interface Entry { id: string; date: string; group: Group; icon: IconName; tone: Tone; title: string; detail?: string; user?: string }

/** Línea de tiempo con todo lo que pasó con el cliente: expediente, cortes, pagos y tareas completadas. */
export function HistorySection({ customerId }: { customerId: string }) {
  const { customerActivity, cutEvents, payments, tasks } = useAppData();
  const [filter, setFilter] = useState<'todo' | Group>('todo');

  const entries: Entry[] = [
    ...customerActivity.filter(item => item.customerId === customerId).map(item => ({
      id: item.id, date: item.date, group: 'expediente' as const, icon: activityType[item.type].icon, tone: 'neutral' as Tone, title: item.text, user: item.user,
    })),
    ...cutEvents.filter(item => item.customerId === customerId).map(item => ({
      id: item.id, date: item.date, group: 'cortes' as const, icon: (item.type === 'suspension' ? 'power' : 'plug') as IconName,
      tone: (item.type === 'suspension' ? 'bad' : 'ok') as Tone, title: item.type === 'suspension' ? 'Servicio suspendido' : 'Servicio reconectado',
      detail: [item.reason, item.note].filter(Boolean).join(' · '), user: item.user,
    })),
    ...payments.filter(item => item.customerId === customerId).map(item => ({
      id: item.id, date: `${item.date}T00:00`, group: 'pagos' as const, icon: 'wallet' as IconName, tone: 'info' as Tone,
      title: `Pago de ${money(item.amount)}`, detail: `${item.method} · factura ${item.invoiceId}`,
    })),
    ...tasks.filter(item => item.customerId === customerId && item.status === 'completada').map(item => ({
      id: item.id, date: `${item.dueDate}T${item.dueTime ?? '00:00'}`, group: 'tareas' as const, icon: taskCategory[item.category].icon, tone: 'ok' as Tone,
      title: `Tarea completada: ${item.title}`, detail: item.assignee,
    })),
  ].sort((a, b) => b.date.localeCompare(a.date));

  const count = (group: Group) => entries.filter(item => item.group === group).length;
  const visible = filter === 'todo' ? entries : entries.filter(item => item.group === filter);
  const days = visible.reduce<Record<string, Entry[]>>((acc, item) => ({ ...acc, [item.date.slice(0, 10)]: [...(acc[item.date.slice(0, 10)] ?? []), item] }), {});

  return <div className="stack">
    <Segmented label="Filtrar historial" value={filter} onChange={setFilter} options={[
      { value: 'todo', label: 'Todo', count: entries.length },
      { value: 'expediente', label: 'Expediente', count: count('expediente') },
      { value: 'cortes', label: 'Cortes', count: count('cortes') },
      { value: 'pagos', label: 'Pagos', count: count('pagos') },
      { value: 'tareas', label: 'Tareas', count: count('tareas') },
    ]} />
    {visible.length === 0 ? <EmptyState icon="history" title="Sin actividad" text="Aquí aparecerán los cambios del perfil, notas, archivos, cortes, pagos y tareas completadas." /> :
      <div className="timeline">
        {Object.entries(days).map(([day, items]) => <section key={day} className="timeline-day">
          <h4>{relativeDay(day)}</h4>
          <ul>{items.map(item => <li key={item.id}>
            <span className={`timeline-icon tone-${item.tone}`}><Icon name={item.icon} size={14} /></span>
            <div>
              <p>{item.title}</p>
              {(item.detail || item.user) && <small>{[item.detail, item.user, item.date.slice(11, 16) !== '00:00' ? item.date.slice(11, 16) : ''].filter(Boolean).join(' · ')}</small>}
            </div>
          </li>)}</ul>
        </section>)}
      </div>}
  </div>;
}

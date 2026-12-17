import { useState } from 'react';
import { tasksApi } from '@/api/resources';
import { useApi } from '@/api/useApi';
import { Icon } from '@/components/Icon';
import { LoadState } from '@/components/LoadState';
import { TaskForm, TaskList } from '@/components/TaskList';
import { EmptyState, PageHeader, Segmented } from '@/components/ui';
import { localDateInput } from '@/lib/format';
import type { Task } from '@/types';

type View = 'abiertas' | 'completada';

const groupsOf = (tasks: Task[], today: string) => [
  { title: 'Atrasadas', tasks: tasks.filter(task => task.dueDate < today) },
  { title: 'Hoy', tasks: tasks.filter(task => task.dueDate === today) },
  { title: 'Próximas', tasks: tasks.filter(task => task.dueDate > today) },
].filter(group => group.tasks.length);

export default function TasksPage() {
  const [view, setView] = useState<View>('abiertas');
  const [creating, setCreating] = useState(false);
  const { data, error, reload } = useApi(async () => ({ view, tasks: await tasksApi.list(view) }), [view], { refreshMs: 60_000 });
  const tasks = data?.view === view ? data.tasks : null;

  return <>
    <PageHeader title="Tareas" note="Instalaciones, soportes y pendientes del equipo." actions={<button data-write className="btn btn-primary" onClick={() => setCreating(true)}><Icon name="plus" size={16} />Nueva tarea</button>} />
    <Segmented label="Estado de las tareas" value={view} onChange={setView} options={[{ value: 'abiertas', label: 'Por hacer' }, { value: 'completada', label: 'Completadas' }]} />
    {!tasks ? <LoadState error={error} onRetry={reload} />
      : !tasks.length ? <EmptyState icon="calendar" title={view === 'abiertas' ? 'No hay tareas por hacer' : 'Aún no hay tareas completadas'} />
        : view === 'completada' ? <div className="list-card"><TaskList tasks={tasks} onChanged={() => void reload()} /></div>
          : groupsOf(tasks, localDateInput()).map(group => <section key={group.title} className="task-group">
            <h2>{group.title}<span>{group.tasks.length}</span></h2>
            <div className="list-card"><TaskList tasks={group.tasks} onChanged={() => void reload()} /></div>
          </section>)}
    {creating && <TaskForm onClose={() => setCreating(false)} onSaved={() => { setView('abiertas'); void reload(); }} />}
  </>;
}

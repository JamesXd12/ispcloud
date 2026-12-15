import { useState } from 'react';
import { Icon } from '@/components/Icon';
import { TaskBoard } from '@/components/TaskBoard';
import { PageHeader } from '@/components/ui';
import { localDateInput } from '@/lib/format';
import { useAppData } from '@/lib/useAppData';

export default function TasksPage() {
  const { tasks } = useAppData();
  const [view, setView] = useState<'lista' | 'tablero'>(() => (localStorage.getItem('isp-cloud-task-view') as 'lista' | 'tablero' | null) ?? 'lista');
  const today = localDateInput();
  const todayTasks = tasks.filter(task => task.dueDate === today);
  const summary = [
    { label: 'Para hoy', value: todayTasks.filter(task => task.status !== 'completada').length },
    { label: 'En proceso', value: tasks.filter(task => task.status === 'en_progreso').length },
    { label: 'Atrasadas', value: tasks.filter(task => task.status !== 'completada' && task.dueDate < today).length, tone: 'bad' },
    { label: 'Completadas hoy', value: todayTasks.filter(task => task.status === 'completada').length, tone: 'ok' },
  ];
  function changeView(next: 'lista' | 'tablero') { setView(next); localStorage.setItem('isp-cloud-task-view', next); }

  return <>
    <PageHeader title="Tareas" note="Asigna y sigue el trabajo del equipo; las suspensiones y reconexiones se gestionan en Cortes."
      actions={<div className="view-toggle" role="group" aria-label="Vista">
        <button className={view === 'lista' ? 'active' : ''} aria-pressed={view === 'lista'} onClick={() => changeView('lista')}><Icon name="list" size={16} />Lista</button>
        <button className={view === 'tablero' ? 'active' : ''} aria-pressed={view === 'tablero'} onClick={() => changeView('tablero')}><Icon name="columns" size={16} />Tablero</button>
      </div>} />
    <div className="inline-stats">
      {summary.map(item => <div key={item.label} className={item.tone && item.value ? `tone-${item.tone}` : ''}><b>{item.value}</b><span>{item.label}</span></div>)}
    </div>
    <TaskBoard view={view} />
  </>;
}

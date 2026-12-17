import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '@/components/Icon';
import { FormDialog, FormFooter } from '@/components/RecordForms';
import { notify } from '@/components/Toast';
import { Badge, EmptyState, SearchInput, Segmented } from '@/components/ui';
import { taskCategory, taskPriority, taskStatus } from '@/lib/labels';
import { daysFromToday, localDateInput, normalize, relativeDay } from '@/lib/format';
import { deleteTask, newId, saveTask } from '@/lib/repository';
import { useAppData } from '@/lib/useAppData';
import type { Task, TaskCategory, TaskPriority, TaskStatus } from '@/types';

const categories = Object.keys(taskCategory) as TaskCategory[];
const nextStatus: Record<TaskStatus, TaskStatus> = { pendiente: 'en_progreso', en_progreso: 'completada', completada: 'pendiente' };

export function TaskForm({ task, customerId, onClose }: { task?: Task; customerId?: string; onClose: () => void }) {
  const { customers } = useAppData();
  const [title, setTitle] = useState(task?.title ?? '');
  const [description, setDescription] = useState(task?.description ?? '');
  const [category, setCategory] = useState<TaskCategory>(task?.category ?? 'instalacion');
  const [status, setStatus] = useState<TaskStatus>(task?.status ?? 'pendiente');
  const [priority, setPriority] = useState<TaskPriority>(task?.priority ?? 'media');
  const [dueDate, setDueDate] = useState(task?.dueDate ?? localDateInput());
  const [dueTime, setDueTime] = useState(task?.dueTime ?? '');
  const [owner, setOwner] = useState(task?.customerId ?? customerId ?? '');
  const [assignee, setAssignee] = useState(task?.assignee ?? '');
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    saveTask({ id: task?.id ?? newId('t'), title: title.trim(), description: description.trim(), category, status, priority, dueDate, dueTime: dueTime || undefined, customerId: owner || undefined, assignee: assignee.trim() || undefined });
    notify(task ? 'Tarea actualizada' : 'Tarea creada');
    onClose();
  }
  return <FormDialog title={task ? 'Editar tarea' : 'Nueva tarea'} onClose={onClose}>
    <form className="record-form" onSubmit={submit}>
      <label>Título<input required maxLength={90} value={title} onChange={event => setTitle(event.target.value)} placeholder="Ej. Instalación de fibra" /></label>
      <div className="field-label">Tipo</div>
      <div className="category-picker" role="radiogroup" aria-label="Tipo de tarea">
        {categories.map(item => <button type="button" role="radio" aria-checked={category === item} key={item} className={category === item ? 'active' : ''} onClick={() => setCategory(item)}>
          <Icon name={taskCategory[item].icon} size={16} />{taskCategory[item].label}
        </button>)}
      </div>
      <label>Descripción <span className="optional">opcional</span><textarea rows={2} maxLength={400} value={description} onChange={event => setDescription(event.target.value)} placeholder="Detalles para quien realizará la tarea" /></label>
      <div className="form-grid">
        <label>Fecha<input type="date" required value={dueDate} onChange={event => setDueDate(event.target.value)} /></label>
        <label>Hora<input type="time" value={dueTime} onChange={event => setDueTime(event.target.value)} /></label>
      </div>
      <div className="form-grid">
        <label>Prioridad<select value={priority} onChange={event => setPriority(event.target.value as TaskPriority)}><option value="alta">Alta</option><option value="media">Media</option><option value="baja">Baja</option></select></label>
        <label>Estado<select value={status} onChange={event => setStatus(event.target.value as TaskStatus)}><option value="pendiente">Pendiente</option><option value="en_progreso">En proceso</option><option value="completada">Completada</option></select></label>
      </div>
      <div className="form-grid">
        <label>Cliente<select disabled={Boolean(customerId)} value={owner} onChange={event => setOwner(event.target.value)}><option value="">Sin cliente (general)</option>{customers.map(customer => <option key={customer.id} value={customer.id}>{customer.name}</option>)}</select></label>
        <label>Responsable<input maxLength={60} value={assignee} onChange={event => setAssignee(event.target.value)} placeholder="Ej. Técnico 1" list="assignees" /></label>
      </div>
      <datalist id="assignees"><option value="Técnico 1" /><option value="Técnico 2" /><option value="Caja" /><option value="Administrador" /></datalist>
      <FormFooter onCancel={onClose} submitLabel={task ? 'Guardar cambios' : 'Crear tarea'} />
    </form>
  </FormDialog>;
}

function removeTask(task: Task) {
  if (window.confirm(`¿Eliminar la tarea "${task.title}"?`)) { deleteTask(task.id); notify('Tarea eliminada'); }
}

function StatusButton({ task }: { task: Task }) {
  const meta = taskStatus[task.status];
  return <button data-write="lock" className={`status-pill tone-${meta.tone}`} title={`Cambiar a ${taskStatus[nextStatus[task.status]].label}`} onClick={() => saveTask({ ...task, status: nextStatus[task.status] })}>
    <span className="badge-dot" />{meta.label}
  </button>;
}

function TaskRow({ task, customerName, onEdit, today }: { task: Task; customerName?: string; onEdit: () => void; today: string }) {
  const done = task.status === 'completada';
  const late = !done && task.dueDate < today;
  const category = taskCategory[task.category] ?? taskCategory.otra;
  return <li className={`task-row${done ? ' done' : ''}${late ? ' late' : ''}`}>
    <button data-write="lock" className="check" aria-pressed={done} aria-label={done ? 'Reabrir tarea' : 'Completar tarea'} onClick={() => saveTask({ ...task, status: done ? 'pendiente' : 'completada' })}>{done && <Icon name="check" size={13} />}</button>
    <span className="task-when">{task.dueTime ?? 'Sin hora'}{late && <small>{relativeDay(task.dueDate)}</small>}</span>
    <span className="cat-chip" title={category.label}><Icon name={category.icon} size={15} /></span>
    <div className="task-main">
      <strong>{task.title}</strong>
      <span>{category.label}{customerName && task.customerId ? <> · <Link to={`/admin/clientes?ver=${task.customerId}`}>{customerName}</Link></> : ''}{task.description ? ` · ${task.description}` : ''}</span>
    </div>
    <span className="task-meta">
      {task.priority === 'alta' && !done && <Badge tone="bad" dot={false}>Alta</Badge>}
      {task.assignee && <span className="assignee">{task.assignee}</span>}
    </span>
    <StatusButton task={task} />
    <span className="row-actions">
      <button data-write className="btn btn-ghost btn-icon btn-sm" onClick={onEdit} aria-label={`Editar ${task.title}`}><Icon name="edit" size={15} /></button>
      <button data-write className="btn btn-ghost btn-icon btn-sm danger-text" onClick={() => removeTask(task)} aria-label={`Eliminar ${task.title}`}><Icon name="trash" size={15} /></button>
    </span>
  </li>;
}

function TaskCard({ task, customerName, onEdit, today }: { task: Task; customerName?: string; onEdit: () => void; today: string }) {
  const late = task.status !== 'completada' && task.dueDate < today;
  const category = taskCategory[task.category] ?? taskCategory.otra;
  return <article className={`task-card${late ? ' late' : ''}${task.status === 'completada' ? ' done' : ''}`}>
    <div className="task-card-top">
      <span className="cat-label"><Icon name={category.icon} size={14} />{category.label}</span>
      <Badge tone={taskPriority[task.priority].tone} dot={false}>{taskPriority[task.priority].label}</Badge>
    </div>
    <h3>{task.title}</h3>
    {task.description && <p>{task.description}</p>}
    <div className="task-card-meta">
      <span className={late ? 'late-text' : ''}><Icon name="clock" size={14} />{relativeDay(task.dueDate)}{task.dueTime ? ` · ${task.dueTime}` : ''}</span>
      {customerName && <Link to={`/admin/clientes?ver=${task.customerId}`}>{customerName}</Link>}
      {task.assignee && <span>{task.assignee}</span>}
    </div>
    <footer>
      {task.status !== 'completada'
        ? <button data-write className="btn btn-secondary btn-sm" onClick={() => saveTask({ ...task, status: nextStatus[task.status] })}><Icon name={task.status === 'pendiente' ? 'play' : 'check'} size={14} />{task.status === 'pendiente' ? 'Iniciar' : 'Completar'}</button>
        : <button data-write className="btn btn-ghost btn-sm" onClick={() => saveTask({ ...task, status: 'pendiente' })}>Reabrir</button>}
      <span className="row-actions">
        <button data-write className="btn btn-ghost btn-icon btn-sm" onClick={onEdit} aria-label={`Editar ${task.title}`}><Icon name="edit" size={15} /></button>
        <button data-write className="btn btn-ghost btn-icon btn-sm danger-text" onClick={() => removeTask(task)} aria-label={`Eliminar ${task.title}`}><Icon name="trash" size={15} /></button>
      </span>
    </footer>
  </article>;
}

type View = 'lista' | 'tablero';
type StatusFilter = 'activas' | 'todas' | 'completadas';

/** Agrupa por día: atrasadas, hoy, mañana y próximas. */
function groupByDay(tasks: Task[], today: string) {
  const groups: { key: string; title: string; tasks: Task[] }[] = [];
  const push = (key: string, title: string, task: Task) => {
    let group = groups.find(item => item.key === key);
    if (!group) { group = { key, title, tasks: [] }; groups.push(group); }
    group.tasks.push(task);
  };
  tasks.forEach(task => {
    const diff = daysFromToday(task.dueDate);
    if (diff < 0 && task.status !== 'completada') push('late', 'Atrasadas', task);
    else if (diff < 0) push('past', 'Anteriores', task);
    else if (diff === 0) push('today', 'Hoy', task);
    else if (diff === 1) push('tomorrow', 'Mañana', task);
    else push('next', 'Próximos días', task);
  });
  const order = ['late', 'today', 'tomorrow', 'next', 'past'];
  return groups.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
}

export function TaskBoard({ customerId, view = 'lista', showToolbar = true }: { customerId?: string; view?: View; showToolbar?: boolean }) {
  const { tasks, customers } = useAppData();
  const [category, setCategory] = useState<'todas' | TaskCategory>('todas');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('activas');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Task | null>(null);
  const [creating, setCreating] = useState(false);
  const today = localDateInput();
  const nameOf = (id?: string) => customers.find(customer => customer.id === id)?.name;

  const scoped = tasks.filter(task => !customerId || task.customerId === customerId);
  const visible = scoped.filter(task => {
    const q = normalize(query);
    const matchesQuery = !q || [task.title, task.description, task.assignee ?? '', nameOf(task.customerId) ?? ''].some(value => normalize(value).includes(q));
    const matchesCategory = category === 'todas' || task.category === category;
    const matchesStatus = view === 'tablero' || statusFilter === 'todas' || (statusFilter === 'activas' ? task.status !== 'completada' || task.dueDate === today : task.status === 'completada');
    return matchesQuery && matchesCategory && matchesStatus;
  }).sort((a, b) => `${a.dueDate} ${a.dueTime ?? '99'}`.localeCompare(`${b.dueDate} ${b.dueTime ?? '99'}`));

  const categoryOptions = [{ value: 'todas' as const, label: 'Todas', count: scoped.filter(task => task.status !== 'completada').length },
    ...categories.map(item => ({ value: item, label: taskCategory[item].label.replace(' técnico', ''), count: scoped.filter(task => task.category === item && task.status !== 'completada').length }))];

  return <>
    {showToolbar && <div className="toolbar">
      <SearchInput value={query} onChange={setQuery} placeholder="Buscar por título, cliente o responsable" label="Buscar tareas" />
      {view === 'lista' && <select className="select" value={statusFilter} onChange={event => setStatusFilter(event.target.value as StatusFilter)} aria-label="Mostrar">
        <option value="activas">Pendientes y de hoy</option><option value="todas">Todas</option><option value="completadas">Completadas</option>
      </select>}
      <button data-write className="btn btn-primary" onClick={() => setCreating(true)}><Icon name="plus" size={16} />Nueva tarea</button>
    </div>}
    {showToolbar && <Segmented label="Filtrar por tipo" options={categoryOptions} value={category} onChange={setCategory} />}
    {!showToolbar && <div className="section-actions"><button data-write className="btn btn-secondary btn-sm" onClick={() => setCreating(true)}><Icon name="plus" size={15} />Nueva tarea</button></div>}

    {visible.length === 0 ? <EmptyState icon="calendar" title="No hay tareas para mostrar" text="Cambia los filtros o crea una tarea nueva." /> :
      view === 'lista'
        ? <div className="task-groups">{groupByDay(visible, today).map(group => <section key={group.key} className={`task-group ${group.key}`}>
            <h3>{group.title}<span>{group.tasks.length}</span></h3>
            <ul className="task-list">{group.tasks.map(task => <TaskRow key={task.id} task={task} today={today} customerName={nameOf(task.customerId)} onEdit={() => setEditing(task)} />)}</ul>
          </section>)}</div>
        : <div className="board">{(['pendiente', 'en_progreso', 'completada'] as TaskStatus[]).map(status => {
            const laneTasks = visible.filter(task => task.status === status);
            return <section className={`lane ${status}`} key={status} aria-label={`${taskStatus[status].label}: ${laneTasks.length}`}>
              <header><span className={`badge ${taskStatus[status].tone}`}><span className="badge-dot" />{taskStatus[status].label}</span><span className="lane-count">{laneTasks.length}</span></header>
              {laneTasks.length === 0 ? <p className="lane-empty">Sin tareas</p> :
                laneTasks.map(task => <TaskCard key={task.id} task={task} today={today} customerName={nameOf(task.customerId)} onEdit={() => setEditing(task)} />)}
            </section>;
          })}</div>}
    {(creating || editing) && <TaskForm task={editing ?? undefined} customerId={customerId} onClose={() => { setCreating(false); setEditing(null); }} />}
  </>;
}

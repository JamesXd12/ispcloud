import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '@/api/client';
import { customersApi, tasksApi } from '@/api/resources';
import { useApi } from '@/api/useApi';
import { FormDialog } from '@/components/FormDialog';
import { Field } from '@/components/FormField';
import { Icon } from '@/components/Icon';
import { ConfirmDialog } from '@/components/overlays';
import { notify } from '@/components/Toast';
import { Badge, Segmented } from '@/components/ui';
import { localDateInput, relativeDay, whatsappUrl } from '@/lib/format';
import { taskKind, taskStatus } from '@/lib/labels';
import type { Customer, Task, TaskKind } from '@/types';

const KINDS = (Object.keys(taskKind) as TaskKind[]).map(value => ({ value, label: taskKind[value].label }));

export function TaskForm({ task, customer, onClose, onSaved }: { task?: Task; customer?: Pick<Customer, 'id' | 'name'>; onClose: () => void; onSaved: () => void }) {
  const { data: customers } = useApi(() => customer ? Promise.resolve([]) : customersApi.list(), []);
  const [kind, setKind] = useState<TaskKind>(task?.kind ?? 'soporte');
  const [title, setTitle] = useState(task?.title ?? '');
  const [description, setDescription] = useState(task?.description ?? '');
  const [customerId, setCustomerId] = useState(task?.customerId ?? customer?.id ?? '');
  const [dueDate, setDueDate] = useState(task?.dueDate ?? localDateInput());
  const [assignee, setAssignee] = useState(task?.assignee ?? '');

  async function save() {
    const input = { kind, title, description: description || null, customerId: customerId || null, dueDate, assignee: assignee || null };
    if (task) await tasksApi.update(task.id, input); else await tasksApi.create({ ...input, status: 'pendiente' });
    notify(task ? 'Tarea actualizada' : 'Tarea creada');
    onSaved();
  }

  return <FormDialog title={task ? 'Editar tarea' : 'Nueva tarea'} subtitle={customer?.name} submitLabel={task ? 'Guardar' : 'Crear tarea'} onSubmit={save} onClose={onClose}>
    {fields => <>
      <Segmented label="Tipo de tarea" value={kind} onChange={setKind} options={KINDS} />
      <Field label="Qué hay que hacer" error={fields.title}><input value={title} onChange={event => setTitle(event.target.value)} placeholder="Instalar fibra, revisar señal…" maxLength={90} data-autofocus /></Field>
      {!customer && <Field label="Cliente" optional error={fields.customerId}>
        <select value={customerId} onChange={event => setCustomerId(event.target.value)}>
          <option value="">Sin cliente</option>
          {customers?.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          {!customers && task?.customerId && <option value={task.customerId}>{task.customerName}</option>}
        </select>
      </Field>}
      <div className="form-grid">
        <Field label="Fecha" error={fields.dueDate}><input type="date" value={dueDate} onChange={event => setDueDate(event.target.value)} /></Field>
        <Field label="Responsable" optional error={fields.assignee}><input value={assignee} onChange={event => setAssignee(event.target.value)} maxLength={60} autoComplete="off" /></Field>
      </div>
      <Field label="Detalles" optional error={fields.description}><textarea rows={3} value={description} onChange={event => setDescription(event.target.value)} maxLength={500} /></Field>
    </>}
  </FormDialog>;
}

/** Tareas con un botón grande para dar el siguiente paso, pensado para usarse desde el celular. */
export function TaskList({ tasks, onChanged, showCustomer = true }: { tasks: Task[]; onChanged: () => void; showCustomer?: boolean }) {
  const [editing, setEditing] = useState<Task | null>(null);
  const [removing, setRemoving] = useState<Task | null>(null);
  const [busy, setBusy] = useState('');
  const today = localDateInput();

  async function run(task: Task, action: () => Promise<unknown>, message: string) {
    setBusy(task.id);
    try { await action(); notify(message); onChanged(); } catch (caught) { notify(caught instanceof ApiError ? caught.message : 'No se pudo guardar.', 'bad'); } finally { setBusy(''); }
  }

  return <>
    <ul className="record-list">{tasks.map(task => {
      const status = taskStatus[task.status];
      const done = task.status === 'completada';
      const late = !done && task.dueDate < today;
      return <li key={task.id} className={`record${done ? ' done' : ''}`}>
        <span className="cat-chip" title={taskKind[task.kind].label}><Icon name={taskKind[task.kind].icon} size={16} /></span>
        <div className="record-main">
          <strong>{task.title}</strong>
          <span>
            <span className={late ? 'late-text' : undefined}>{done ? `Completada ${relativeDay(task.completedAt ?? task.dueDate).toLocaleLowerCase('es')}` : `${late ? 'Atrasada · ' : ''}${relativeDay(task.dueDate)}`}</span>
            {task.assignee && ` · ${task.assignee}`}
            {showCustomer && task.customerId && <> · <Link to={`/admin/clientes/${task.customerId}`}>{task.customerName}</Link></>}
          </span>
          {task.description && <p>{task.description}</p>}
        </div>
        <Badge tone={status.tone}>{status.label}</Badge>
        <div className="record-actions">
          {showCustomer && task.customerPhone && !done && <a className="btn btn-ghost btn-icon btn-sm" href={whatsappUrl(task.customerPhone)} target="_blank" rel="noreferrer" aria-label={`Escribir por WhatsApp a ${task.customerName}`}><Icon name="message" size={16} /></a>}
          <button data-write className="btn btn-ghost btn-icon btn-sm" onClick={() => setEditing(task)} aria-label={`Editar ${task.title}`}><Icon name="edit" size={16} /></button>
          <button data-write className="btn btn-ghost btn-icon btn-sm" onClick={() => setRemoving(task)} aria-label={`Eliminar ${task.title}`}><Icon name="trash" size={16} /></button>
          <button data-write className={`btn btn-sm ${done ? 'btn-ghost' : 'btn-secondary'}`} disabled={busy === task.id} onClick={() => void run(task, () => tasksApi.update(task.id, { status: status.next }), `Tarea: ${taskStatus[status.next].label.toLocaleLowerCase('es')}`)}>
            <Icon name={status.icon} size={15} />{status.action}
          </button>
        </div>
      </li>;
    })}</ul>
    {editing && <TaskForm task={editing} onClose={() => setEditing(null)} onSaved={onChanged} />}
    {removing && <ConfirmDialog title="Eliminar tarea" text={<>Se eliminará «{removing.title}». No se puede deshacer.</>} onClose={() => setRemoving(null)}
      onConfirm={() => void run(removing, () => tasksApi.remove(removing.id), 'Tarea eliminada')} />}
  </>;
}

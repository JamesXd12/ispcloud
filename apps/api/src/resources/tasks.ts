import { Hono } from 'hono';
import type { Task, TaskKind, TaskStatus } from '@isp-cloud/shared-types';
import { assignments, fieldError, Input, isForeignKeyError, jsonError, nowSeconds, readBody, today, type AppContext, type AppEnv, type Row } from '../http';

export const tasks = new Hono<AppEnv>();

const KINDS = ['instalacion', 'soporte', 'otra'] as const;
const STATUSES = ['pendiente', 'en_proceso', 'completada'] as const;

export const TASK_SELECT = `SELECT t.*, c.name AS customer_name, c.phone AS customer_phone FROM tasks t LEFT JOIN customers c ON c.tenant_id = t.tenant_id AND c.id = t.customer_id WHERE t.tenant_id = ?1`;
const text = (value: unknown) => value ? String(value) : null;
export const toTask = (row: Row): Task => ({
  id: String(row.id), title: String(row.title), kind: row.kind as TaskKind, description: text(row.description), status: row.status as TaskStatus, dueDate: String(row.due_date),
  assignee: text(row.assignee), customerId: text(row.customer_id), customerName: text(row.customer_name), customerPhone: text(row.customer_phone), completedAt: text(row.completed_at),
});

const findTask = (context: AppContext, id: string) => context.env.DB.prepare(`${TASK_SELECT} AND t.id = ?2`).bind(context.get('identity').tenantId, id).first<Row>();

function readTask(body: Row, creating: boolean) {
  const input = new Input(body);
  const values: Row = {};
  const sent = (key: string) => creating || input.has(key);
  if (sent('title')) values.title = input.required('title', 90, 'Escribe qué hay que hacer.');
  if (sent('kind')) values.kind = input.oneOf('kind', KINDS, 'Elige un tipo.');
  if (sent('dueDate')) values.due_date = input.date('dueDate');
  if (sent('description')) values.description = input.optional('description', 500);
  if (sent('customerId')) values.customer_id = input.optional('customerId', 100);
  if (sent('assignee')) values.assignee = input.optional('assignee', 60);
  if (input.has('status')) values.status = input.oneOf('status', STATUSES, 'Elige un estado.');
  return { values, errors: input.errors, invalid: input.invalid };
}
const missingCustomer = { customerId: 'Elige otro cliente.' };

tasks.get('/', async (context) => {
  const done = context.req.query('status') === 'completada';
  const { results } = await context.env.DB.prepare(done
    ? `${TASK_SELECT} AND t.status = 'completada' ORDER BY t.completed_at DESC, t.created_at DESC LIMIT 100`
    : `${TASK_SELECT} AND t.status IN ('pendiente', 'en_proceso') ORDER BY t.due_date, t.created_at`).bind(context.get('identity').tenantId).all<Row>();
  return context.json(results.map(toTask));
});

tasks.post('/', async (context) => {
  const { values, errors, invalid } = readTask(await readBody(context), true);
  if (invalid) return fieldError(context, 400, 'Revisa los datos de la tarea.', errors);
  const id = crypto.randomUUID();
  const status = values.status ?? 'pendiente';
  try {
    await context.env.DB.prepare(`INSERT INTO tasks (tenant_id, id, customer_id, kind, title, description, status, due_date, assignee, completed_at, created_at)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)`)
      .bind(context.get('identity').tenantId, id, values.customer_id, values.kind, values.title, values.description, status, values.due_date, values.assignee, status === 'completada' ? today() : null, nowSeconds()).run();
  } catch (error) {
    if (isForeignKeyError(error)) return fieldError(context, 400, 'El cliente ya no existe.', missingCustomer);
    throw error;
  }
  return context.json(toTask((await findTask(context, id))!), 201);
});

/** Edición parcial: sirve tanto para el formulario como para avanzar el estado. */
tasks.patch('/:id', async (context) => {
  const { values, errors, invalid } = readTask(await readBody(context), false);
  if (invalid) return fieldError(context, 400, 'Revisa los datos de la tarea.', errors);
  if (!Object.keys(values).length) return jsonError(context, 400, 'No hay cambios que guardar.');
  const id = context.req.param('id');
  const set = assignments(values, 4);
  // Editar una tarea ya completada no cambia el día en que se completó.
  const completed = values.status === 'completada' ? ', completed_at = COALESCE(completed_at, ?3)' : values.status ? ', completed_at = NULL' : '';
  try {
    await context.env.DB.prepare(`UPDATE tasks SET ${set.sql}${completed} WHERE tenant_id = ?1 AND id = ?2 AND ?3 IS NOT NULL`)
      .bind(context.get('identity').tenantId, id, today(), ...set.values).run();
  } catch (error) {
    if (isForeignKeyError(error)) return fieldError(context, 400, 'El cliente ya no existe.', missingCustomer);
    throw error;
  }
  const row = await findTask(context, id);
  return row ? context.json(toTask(row)) : jsonError(context, 404, 'Tarea no encontrada.');
});

tasks.delete('/:id', async (context) => {
  const result = await context.env.DB.prepare('DELETE FROM tasks WHERE tenant_id = ?1 AND id = ?2').bind(context.get('identity').tenantId, context.req.param('id')).run();
  return Number(result.meta.changes) ? context.body(null, 204) : jsonError(context, 404, 'Tarea no encontrada.');
});

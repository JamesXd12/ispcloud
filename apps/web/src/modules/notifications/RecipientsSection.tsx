import { useState, type FormEvent } from 'react';
import { ApiError } from '@/api/client';
import { notificationsApi } from '@/api/notifications';
import { useApi } from '@/api/useApi';
import { ApiErrorState } from '@/components/ApiErrorState';
import { Field, formErrorMessage } from '@/components/FormField';
import { Icon } from '@/components/Icon';
import { ConfirmDialog, Modal } from '@/components/overlays';
import { notify } from '@/components/Toast';
import { Badge, DataTable, EmptyState } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { formatPhone } from '@/lib/format';
import { eventType, eventTypeGroups } from '@/lib/labels';
import type { EventType, NotificationRecipient } from '@/types';

const DEFAULT_TYPES: EventType[] = ['device_down', 'device_up', 'monitor_error', 'integration_error'];

/** Quién recibe los avisos y de qué tipos de evento. */
export function RecipientsSection() {
  const { data: recipients, error, loading, reload } = useApi(() => notificationsApi.recipients(), []);
  const [editing, setEditing] = useState<NotificationRecipient | 'new' | null>(null);
  const canEdit = useAuth().can('admin');

  if (error && !recipients) return <ApiErrorState error={error} onRetry={reload} />;
  if (loading && !recipients) return <p className="muted small" role="status">Cargando destinatarios…</p>;
  const list = recipients ?? [];

  return <>
    <div className="section-head">
      <p className="muted small">Cada destinatario recibe solo los tipos de evento que marques. Para que un evento se envíe, además debe tener una plantilla en la pestaña Plantillas.</p>
      {canEdit && <button className="btn btn-primary btn-sm" onClick={() => setEditing('new')}><Icon name="plus" size={15} />Agregar destinatario</button>}
    </div>
    {list.length === 0
      ? <EmptyState icon="users" title="Sin destinatarios" text="Agrega a los técnicos o responsables que deben enterarse de las caídas."
        action={canEdit && <button className="btn btn-primary btn-sm" onClick={() => setEditing('new')}><Icon name="plus" size={14} />Agregar destinatario</button>} />
      : <DataTable rows={list} onRowClick={canEdit ? row => setEditing(row) : undefined} columns={[
        { header: 'Nombre', render: row => <strong>{row.name}</strong>, sortValue: row => row.name },
        { header: 'WhatsApp', render: row => <span className="mono nowrap">{formatPhone(row.phone)}</span> },
        { header: 'Avisos', render: row => <span className="small">{row.eventTypes.map(type => eventType[type].label).join(' · ')}</span> },
        { header: 'Estado', render: row => <Badge tone={row.enabled ? 'ok' : 'neutral'}>{row.enabled ? 'Recibe avisos' : 'En pausa'}</Badge> },
      ]} />}
    {editing && <RecipientForm recipient={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} onSaved={() => void reload()} />}
  </>;
}

function RecipientForm({ recipient, onClose, onSaved }: { recipient?: NotificationRecipient; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(recipient?.name ?? '');
  const [phone, setPhone] = useState(recipient ? `+${recipient.phone}` : '');
  const [enabled, setEnabled] = useState(recipient?.enabled ?? true);
  const [types, setTypes] = useState<EventType[]>(recipient?.eventTypes ?? DEFAULT_TYPES);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const toggle = (type: EventType) => setTypes(current => current.includes(type) ? current.filter(item => item !== type) : [...current, type]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFields({}); setError(''); setSaving(true);
    const input = { name: name.trim(), phone, enabled, eventTypes: types };
    try {
      if (recipient) await notificationsApi.updateRecipient(recipient.id, input);
      else await notificationsApi.createRecipient(input);
      notify(recipient ? 'Destinatario actualizado' : `Destinatario «${input.name}» agregado`);
      onSaved(); onClose();
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : null;
      setFields(apiError?.fields ?? {});
      setError(formErrorMessage(apiError?.fields ?? {}, apiError?.message ?? 'No se pudo guardar.'));
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!recipient) return;
    try {
      await notificationsApi.removeRecipient(recipient.id);
      notify('Destinatario eliminado');
      onSaved(); onClose();
    } catch (caught) {
      notify(caught instanceof ApiError ? caught.message : 'No se pudo eliminar.', 'bad');
    }
  }

  return <Modal title={recipient ? 'Editar destinatario' : 'Nuevo destinatario'} subtitle={recipient?.name} onClose={onClose}>
    <form className="record-form" onSubmit={submit} noValidate>
      <div className="form-grid">
        <Field label="Nombre" error={fields.name}><input value={name} onChange={event => setName(event.target.value)} placeholder="Técnico de turno" autoComplete="off" /></Field>
        <Field label="WhatsApp" error={fields.phone} hint="Celular de Ecuador (099…) o formato internacional (+…).">
          <input value={phone} onChange={event => setPhone(event.target.value)} inputMode="tel" placeholder="099 123 4567" autoComplete="off" />
        </Field>
      </div>
      <fieldset className={fields.eventTypes ? 'check-groups has-error' : 'check-groups'}>
        <legend>Avisar de</legend>
        {eventTypeGroups.map(group => <div key={group.label} className="check-group">
          <span>{group.label}</span>
          {group.types.map(type => <label key={type} className="check-row"><input type="checkbox" checked={types.includes(type)} onChange={() => toggle(type)} />{eventType[type].label}</label>)}
        </div>)}
        {fields.eventTypes && <span className="field-error" role="alert">Marca al menos un tipo de evento.</span>}
      </fieldset>
      <label className="check-row"><input type="checkbox" checked={enabled} onChange={event => setEnabled(event.target.checked)} />Recibe avisos (desmarca para pausarlo sin borrarlo)</label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <footer className="form-footer">
        {recipient && <button type="button" className="btn btn-ghost danger-text footer-start" onClick={() => setDeleting(true)}><Icon name="trash" size={15} />Eliminar</button>}
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancelar</button>
        <button className="btn btn-primary" type="submit" disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</button>
      </footer>
    </form>
    {deleting && <ConfirmDialog title="Eliminar destinatario" onConfirm={() => void remove()} onClose={() => setDeleting(false)}
      text={<>Se eliminará <b>{recipient?.name}</b>. Su historial de mensajes se conserva.</>} />}
  </Modal>;
}

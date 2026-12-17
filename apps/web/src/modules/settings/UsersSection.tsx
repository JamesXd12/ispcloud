import { useState, type FormEvent } from 'react';
import { usersApi } from '@/api/auth';
import { ApiError } from '@/api/client';
import { useApi } from '@/api/useApi';
import { ApiErrorState } from '@/components/ApiErrorState';
import { Field, formErrorMessage } from '@/components/FormField';
import { Icon } from '@/components/Icon';
import { Modal } from '@/components/overlays';
import { notify } from '@/components/Toast';
import { Badge, DataTable, Panel } from '@/components/ui';
import { PASSWORD_MIN, useAuth } from '@/lib/auth';
import { formatUtc } from '@/lib/format';
import { role } from '@/lib/labels';
import type { AuthUser, CompanyEvent, Role } from '@/types';

const ROLES: Role[] = ['lectura', 'operador', 'admin'];

/** Usuarios del panel (solo administradores). No se borran: se desactivan y así su actividad conserva el nombre. */
export function UsersSection() {
  const { data: users, error, loading, reload } = useApi(() => usersApi.list(), []);
  const [editing, setEditing] = useState<AuthUser | 'new' | null>(null);
  const [resetting, setResetting] = useState<AuthUser | null>(null);
  const { user: me } = useAuth();

  if (error && !users) return <ApiErrorState error={error} onRetry={reload} />;
  if (loading && !users) return <p className="muted small" role="status">Cargando usuarios…</p>;

  return <>
    <div className="section-head">
      <p className="muted small">
        <b>Lectura</b> solo ve. <b>Operador</b> además registra clientes, facturas, pagos y tareas. <b>Administrador</b> además anula pagos y gestiona planes, usuarios y empresa.
      </p>
      <button className="btn btn-primary btn-sm" onClick={() => setEditing('new')}><Icon name="plus" size={15} />Agregar usuario</button>
    </div>
    <DataTable rows={users ?? []} onRowClick={row => setEditing(row)} columns={[
      { header: 'Nombre', sortValue: row => row.name, render: row => <div className="cell-stack">
        <strong>{row.name}{row.id === me?.id && <span className="muted"> (tú)</span>}</strong><span className="muted small">{row.email}</span>
      </div> },
      { header: 'Rol', sortValue: row => row.role, render: row => <Badge tone={role[row.role].tone}>{role[row.role].label}</Badge> },
      { header: 'Estado', render: row => <Badge tone={row.active ? 'ok' : 'neutral'}>{row.active ? 'Activo' : 'Desactivado'}</Badge> },
      { header: 'Último ingreso', render: row => <span className="small nowrap">{row.lastLoginAt ? formatUtc(row.lastLoginAt) : 'Nunca'}</span> },
      { header: '', render: row => <button className="btn btn-ghost btn-sm" onClick={event => { event.stopPropagation(); setResetting(row); }}>
        <Icon name="key" size={14} />Asignar contraseña
      </button> },
    ]} />
    {editing && <UserForm user={editing === 'new' ? undefined : editing} isSelf={editing !== 'new' && editing.id === me?.id}
      onClose={() => setEditing(null)} onSaved={() => void reload()} />}
    <PlatformEvents />
    {resetting && <ResetPasswordForm user={resetting} isSelf={resetting.id === me?.id} onClose={() => setResetting(null)} />}
  </>;
}

const EVENT_LABEL: Record<CompanyEvent['action'], string> = {
  created: 'Creó la empresa', suspended: 'Suspendió el acceso', reactivated: 'Reactivó el acceso', password_reset: 'Asignó una contraseña temporal a',
};

/** Transparencia: lo que hizo el administrador de la plataforma sobre esta empresa. */
function PlatformEvents() {
  const { data: events } = useApi(() => usersApi.platformEvents(), []);
  if (!events?.length) return null;
  return <Panel title="Acciones de la plataforma en tu empresa" icon="history" className="platform-events">
    <ul className="nearby-list">{events.map(event => <li key={event.id}>
      <span>{EVENT_LABEL[event.action]} {event.detail}<small>{event.actorName} · administrador de la plataforma</small></span>
      <span className="small nowrap">{formatUtc(event.createdAt)}</span>
    </li>)}</ul>
  </Panel>;
}

function UserForm({ user, isSelf, onClose, onSaved }: { user?: AuthUser; isSelf: boolean; onClose: () => void; onSaved: () => void }) {
  const { user: me, setUser } = useAuth();
  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [userRole, setUserRole] = useState<Role>(user?.role ?? 'operador');
  const [active, setActive] = useState(user?.active ?? true);
  const [password, setPassword] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFields({}); setError(''); setSaving(true);
    try {
      if (user) {
        const saved = await usersApi.update(user.id, { name: name.trim(), email, role: userRole, active });
        if (isSelf) setUser({ ...me, ...saved });
        notify('Usuario actualizado');
      } else {
        await usersApi.create({ name: name.trim(), email, role: userRole, password });
        notify(`Usuario «${name.trim()}» creado. Entrégale su contraseña por un medio seguro.`);
      }
      onSaved(); onClose();
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : null;
      setFields(apiError?.fields ?? {});
      setError(formErrorMessage(apiError?.fields ?? {}, apiError?.message ?? 'No se pudo guardar.'));
    } finally {
      setSaving(false);
    }
  }

  return <Modal title={user ? 'Editar usuario' : 'Nuevo usuario'} subtitle={user?.email} onClose={onClose}>
    <form className="record-form" onSubmit={submit} noValidate>
      <div className="form-grid">
        <Field label="Nombre" error={fields.name}><input value={name} onChange={event => setName(event.target.value)} autoComplete="off" /></Field>
        <Field label="Correo" error={fields.email} hint="Con este correo inicia sesión. Solo puede estar en una empresa.">
          <input type="email" value={email} onChange={event => setEmail(event.target.value)} autoComplete="off" />
        </Field>
      </div>
      <Field label="Rol" error={fields.role} hint={isSelf ? 'No puedes cambiar tu propio rol.' : role[userRole].description}>
        <select value={userRole} onChange={event => setUserRole(event.target.value as Role)} disabled={isSelf}>
          {ROLES.map(value => <option key={value} value={value}>{role[value].label}</option>)}
        </select>
      </Field>
      {!user && <Field label="Contraseña inicial" error={fields.password} hint={`Mínimo ${PASSWORD_MIN} caracteres. La persona puede cambiarla luego en Configuración → Mi cuenta.`}>
        <input type="password" value={password} onChange={event => setPassword(event.target.value)} autoComplete="new-password" />
      </Field>}
      {user && !isSelf && <label className="check-row">
        <input type="checkbox" checked={active} onChange={event => setActive(event.target.checked)} />
        Activo (desmarca para quitarle el acceso; se cierran sus sesiones abiertas)
      </label>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <footer className="form-footer">
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancelar</button>
        <button className="btn btn-primary" type="submit" disabled={saving}>{saving ? 'Guardando…' : user ? 'Guardar' : 'Crear usuario'}</button>
      </footer>
    </form>
  </Modal>;
}

function ResetPasswordForm({ user, isSelf, onClose }: { user: AuthUser; isSelf: boolean; onClose: () => void }) {
  const [password, setPassword] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFields({}); setError(''); setSaving(true);
    try {
      await usersApi.resetPassword(user.id, password);
      notify(isSelf ? 'Contraseña cambiada. Vuelve a iniciar sesión.' : `Contraseña de ${user.name} cambiada y sus sesiones cerradas.`);
      onClose();
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : null;
      setFields(apiError?.fields ?? {});
      setError(formErrorMessage(apiError?.fields ?? {}, apiError?.message ?? 'No se pudo cambiar la contraseña.'));
    } finally {
      setSaving(false);
    }
  }

  return <Modal title="Asignar contraseña" subtitle={`${user.name} · ${user.email}`} onClose={onClose} size="sm">
    <form className="record-form" onSubmit={submit} noValidate>
      <p className="muted small">Para cuando alguien olvidó su contraseña. Se cierran todas sus sesiones abiertas{isSelf ? ', también esta' : ''}.</p>
      <Field label="Nueva contraseña" error={fields.password} hint={`Mínimo ${PASSWORD_MIN} caracteres. Entrégala por un medio seguro.`}>
        <input type="password" value={password} onChange={event => setPassword(event.target.value)} autoComplete="new-password" autoFocus />
      </Field>
      {error && <p className="form-error" role="alert">{error}</p>}
      <footer className="form-footer">
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancelar</button>
        <button className="btn btn-primary" type="submit" disabled={saving || !password}>{saving ? 'Guardando…' : 'Asignar'}</button>
      </footer>
    </form>
  </Modal>;
}

import { useState, type FormEvent } from 'react';
import { authApi } from '@/api/auth';
import { ApiError } from '@/api/client';
import { Field, formErrorMessage } from '@/components/FormField';
import { Icon } from '@/components/Icon';
import { notify } from '@/components/Toast';
import { Badge, InfoList, Panel } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { formatUtc } from '@/lib/format';
import { role } from '@/lib/labels';
import { PASSWORD_MIN } from '@/lib/runtime';

export function AccountSection() {
  const { user } = useAuth();
  if (!user) return null;
  return <div className="dash-grid notif-grid">
    <Panel title="Tu cuenta" icon="user">
      <InfoList items={[
        ['Nombre', user.name],
        ['Correo', user.email],
        ['Rol', <Badge key="role" tone={role[user.role].tone}>{role[user.role].label}</Badge>],
        ['Puede', role[user.role].description],
        ['Último inicio de sesión', user.lastLoginAt ? formatUtc(user.lastLoginAt) : '—'],
      ]} />
      <p className="muted small panel-note">Para cambiar tu nombre, correo o rol, pídeselo a un administrador.</p>
    </Panel>
    <PasswordPanel />
  </div>;
}

function PasswordPanel() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    if (next !== repeat) { setFields({ repeat: 'No coincide con la nueva contraseña.' }); return; }
    setFields({}); setSaving(true);
    try {
      await authApi.changePassword(current, next);
      setCurrent(''); setNext(''); setRepeat('');
      notify('Contraseña cambiada. Se cerraron tus sesiones en otros dispositivos.');
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : null;
      setFields(apiError?.fields ?? {});
      setError(formErrorMessage(apiError?.fields ?? {}, apiError?.message ?? 'No se pudo cambiar la contraseña.'));
    } finally {
      setSaving(false);
    }
  }

  return <Panel title="Cambiar contraseña" icon="lock">
    <form className="record-form" onSubmit={submit} noValidate>
      <Field label="Contraseña actual" error={fields.currentPassword}>
        <input type="password" value={current} onChange={event => setCurrent(event.target.value)} autoComplete="current-password" />
      </Field>
      <Field label="Nueva contraseña" error={fields.newPassword} hint={`Mínimo ${PASSWORD_MIN} caracteres. Una frase de varias palabras es fácil de recordar y difícil de adivinar.`}>
        <input type="password" value={next} onChange={event => setNext(event.target.value)} autoComplete="new-password" />
      </Field>
      <Field label="Repite la nueva contraseña" error={fields.repeat}>
        <input type="password" value={repeat} onChange={event => setRepeat(event.target.value)} autoComplete="new-password" />
      </Field>
      {error && <p className="form-error" role="alert">{error}</p>}
      <footer className="form-footer">
        <button className="btn btn-primary" type="submit" disabled={saving || !current || !next || !repeat}>
          <Icon name="key" size={15} />{saving ? 'Guardando…' : 'Cambiar contraseña'}
        </button>
      </footer>
    </form>
  </Panel>;
}

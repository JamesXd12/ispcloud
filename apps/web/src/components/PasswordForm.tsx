import { useState, type FormEvent } from 'react';
import { authApi } from '@/api/auth';
import { ApiError } from '@/api/client';
import { Field, formErrorMessage } from '@/components/FormField';
import { Icon } from '@/components/Icon';
import { PASSWORD_MIN } from '@/lib/auth';

/** Cambio de la propia contraseña: pide la actual y cierra las demás sesiones. */
export function PasswordForm({ currentLabel = 'Contraseña actual', onChanged }: { currentLabel?: string; onChanged: () => void }) {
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
      onChanged();
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : null;
      setFields(apiError?.fields ?? {});
      setError(formErrorMessage(apiError?.fields ?? {}, apiError?.message ?? 'No se pudo cambiar la contraseña.'));
    } finally {
      setSaving(false);
    }
  }

  return <form className="record-form" onSubmit={submit} noValidate>
    <Field label={currentLabel} error={fields.currentPassword}>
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
  </form>;
}

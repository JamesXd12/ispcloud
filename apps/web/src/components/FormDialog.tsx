import { useState, type FormEvent, type ReactNode } from 'react';
import { ApiError } from '@/api/client';
import { formErrorMessage } from '@/components/FormField';
import { Modal } from '@/components/overlays';

/**
 * Formulario en ventana: guarda, muestra los errores de cada campo que devuelve la API y se cierra al terminar.
 * `children` recibe esos errores por campo.
 */
export function FormDialog({ title, subtitle, submitLabel = 'Guardar', danger = false, disabled = false, size, onSubmit, onClose, children }: {
  title: string; subtitle?: ReactNode; submitLabel?: string; danger?: boolean; disabled?: boolean; size?: 'sm' | 'md';
  /** Si devuelve `false`, la ventana sigue abierta. */
  onSubmit: () => Promise<unknown>; onClose: () => void; children: (fields: Record<string, string>) => ReactNode;
}) {
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setFields({}); setError(''); setSaving(true);
    try {
      if (await onSubmit() !== false) onClose();
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : null;
      setFields(apiError?.fields ?? {});
      setError(formErrorMessage(apiError?.fields ?? {}, apiError?.message ?? 'No se pudo guardar.'));
    } finally {
      setSaving(false);
    }
  }

  return <Modal title={title} subtitle={subtitle} onClose={onClose} size={size}>
    <form className="record-form" onSubmit={submit} noValidate>
      {children(fields)}
      {error && <p className="form-error" role="alert">{error}</p>}
      <footer className="form-footer">
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancelar</button>
        <button type="submit" className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} disabled={saving || disabled}>{saving ? 'Guardando…' : submitLabel}</button>
      </footer>
    </form>
  </Modal>;
}

/** Texto de un campo numérico → número, con coma o punto decimal. Vacío o inválido da `NaN` y la API señala el campo. */
export const parseNumber = (text: string) => text.trim() ? Number(text.trim().replace(',', '.')) : NaN;

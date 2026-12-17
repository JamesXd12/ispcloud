import { useState, type FormEvent } from 'react';
import { ApiError } from '@/api/client';
import { companyApi } from '@/api/resources';
import { useApi } from '@/api/useApi';
import { Field, formErrorMessage } from '@/components/FormField';
import { LoadState } from '@/components/LoadState';
import { notify } from '@/components/Toast';
import { Panel } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import type { CompanyInfo } from '@/types';

/** Datos básicos del ISP. */
export function CompanySection() {
  const { data, error, reload } = useApi(() => companyApi.get(), []);
  return data ? <CompanyForm company={data} /> : <LoadState error={error} onRetry={reload} />;
}

function CompanyForm({ company }: { company: CompanyInfo }) {
  const { user, setUser } = useAuth();
  const [values, setValues] = useState(company);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFields({}); setError(''); setSaving(true);
    try {
      const saved = await companyApi.update(values);
      setValues(saved);
      if (user?.company) setUser({ ...user, company: { ...user.company, name: saved.name } });
      notify('Datos de la empresa guardados');
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : null;
      setFields(apiError?.fields ?? {});
      setError(formErrorMessage(apiError?.fields ?? {}, apiError?.message ?? 'No se pudo guardar.'));
    } finally { setSaving(false); }
  }

  const input = (key: keyof CompanyInfo, maxLength: number, type = 'text') =>
    <input type={type} value={values[key] ?? ''} maxLength={maxLength} onChange={event => setValues({ ...values, [key]: event.target.value })} />;
  return <Panel title="Datos de la empresa" icon="settings" className="narrow">
    <form className="record-form" onSubmit={submit} noValidate>
      <Field label="Nombre" error={fields.name}>{input('name', 120)}</Field>
      <div className="form-grid">
        <Field label="Teléfono" optional error={fields.phone}>{input('phone', 30, 'tel')}</Field>
        <Field label="RUC" optional error={fields.taxId}>{input('taxId', 20)}</Field>
      </div>
      <Field label="Dirección" optional error={fields.address}>{input('address', 200)}</Field>
      {error && <p className="form-error" role="alert">{error}</p>}
      <footer className="form-footer"><button className="btn btn-primary" disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</button></footer>
    </form>
  </Panel>;
}

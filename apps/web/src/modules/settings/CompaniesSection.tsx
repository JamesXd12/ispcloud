import { useState, type FormEvent } from 'react';
import { companiesApi } from '@/api/auth';
import { ApiError } from '@/api/client';
import { useApi } from '@/api/useApi';
import { ApiErrorState } from '@/components/ApiErrorState';
import { Field, formErrorMessage } from '@/components/FormField';
import { Icon } from '@/components/Icon';
import { Modal } from '@/components/overlays';
import { notify } from '@/components/Toast';
import { Badge, DataTable } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { formatUtc } from '@/lib/format';
import { PASSWORD_MIN, STORAGE_LIMIT_BYTES } from '@/lib/runtime';
import type { Company } from '@/types';

/** Empresas que usan la plataforma (solo quien la administra). Muestra su cuenta, nunca sus registros. */
export function CompaniesSection() {
  const { data: companies, error, loading, reload } = useApi(() => companiesApi.list(), []);
  const [editing, setEditing] = useState<Company | 'new' | null>(null);
  const { user } = useAuth();

  if (error && !companies) return <ApiErrorState error={error} onRetry={reload} />;
  if (loading && !companies) return <p className="muted small" role="status">Cargando empresas…</p>;

  return <>
    <div className="section-head">
      <p className="muted small">Cada empresa tiene sus propios usuarios, clientes y cobros, y no puede ver los de otra. Aquí ves solo los datos de su cuenta, no sus registros.</p>
      <button className="btn btn-primary btn-sm" onClick={() => setEditing('new')}><Icon name="plus" size={15} />Agregar empresa</button>
    </div>
    <DataTable rows={companies ?? []} onRowClick={row => setEditing(row)} columns={[
      { header: 'Empresa', sortValue: row => row.name, render: row => <div className="cell-stack">
        <strong>{row.name}{row.id === user?.company?.id && <span className="muted"> (la tuya)</span>}</strong><span className="muted small">{row.ownerEmail ?? 'Sin dueño'}</span>
      </div> },
      { header: 'Estado', render: row => <Badge tone={row.active ? 'ok' : 'bad'}>{row.active ? 'Activa' : 'Suspendida'}</Badge> },
      { header: 'Usuarios', sortValue: row => row.users, render: row => row.users },
      { header: 'Espacio', sortValue: row => row.storageBytes, render: row => { const used = row.storageBytes / STORAGE_LIMIT_BYTES * 100; return used < 1 ? '< 1 %' : `${Math.round(used)} %`; } },
      { header: 'Último ingreso', render: row => <span className="small nowrap">{row.lastLoginAt ? formatUtc(row.lastLoginAt) : 'Nunca'}</span> },
    ]} />
    {editing && <CompanyForm company={editing === 'new' ? undefined : editing} isOwn={editing !== 'new' && editing.id === user?.company?.id}
      onClose={() => setEditing(null)} onSaved={() => void reload()} />}
  </>;
}

function CompanyForm({ company, isOwn, onClose, onSaved }: { company?: Company; isOwn: boolean; onClose: () => void; onSaved: () => void }) {
  const { user, setUser } = useAuth();
  const [companyName, setCompanyName] = useState(company?.name ?? '');
  const [active, setActive] = useState(company?.active ?? true);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFields({}); setError(''); setSaving(true);
    try {
      if (company) {
        const saved = await companiesApi.update(company.id, { companyName: companyName.trim(), active });
        if (isOwn && user) setUser({ ...user, company: { id: saved.id, name: saved.name } });
        notify('Empresa actualizada');
      } else {
        await companiesApi.create({ companyName: companyName.trim(), name: name.trim(), email, password });
        notify(`Empresa «${companyName.trim()}» creada. Entrega la contraseña a su administrador por un medio seguro.`);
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

  return <Modal title={company ? 'Editar empresa' : 'Nueva empresa'} subtitle={company ? company.ownerEmail ?? undefined : 'Empieza vacía y con su propio administrador.'} onClose={onClose}>
    <form className="record-form" onSubmit={submit} noValidate>
      <Field label="Nombre de la empresa" error={fields.companyName}><input value={companyName} onChange={event => setCompanyName(event.target.value)} autoComplete="off" /></Field>
      {!company && <>
        <div className="form-grid">
          <Field label="Nombre del administrador" error={fields.name}><input value={name} onChange={event => setName(event.target.value)} autoComplete="off" /></Field>
          <Field label="Correo del administrador" error={fields.email} hint="Con este correo inicia sesión. No puede estar en otra empresa.">
            <input type="email" value={email} onChange={event => setEmail(event.target.value)} autoComplete="off" />
          </Field>
        </div>
        <Field label="Contraseña inicial" error={fields.password} hint={`Mínimo ${PASSWORD_MIN} caracteres. Pídele que la cambie al entrar, en Configuración → Mi cuenta.`}>
          <input type="password" value={password} onChange={event => setPassword(event.target.value)} autoComplete="new-password" />
        </Field>
      </>}
      {company && !isOwn && <label className="check-row">
        <input type="checkbox" checked={active} onChange={event => setActive(event.target.checked)} />
        Activa (desmarca para suspender el acceso de todos sus usuarios; sus datos se conservan)
      </label>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <footer className="form-footer">
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancelar</button>
        <button className="btn btn-primary" type="submit" disabled={saving}>{saving ? 'Guardando…' : company ? 'Guardar' : 'Crear empresa'}</button>
      </footer>
    </form>
  </Modal>;
}

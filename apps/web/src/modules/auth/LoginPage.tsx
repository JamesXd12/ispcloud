import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { authApi } from '@/api/auth';
import { ApiError } from '@/api/client';
import { useApi } from '@/api/useApi';
import { Field } from '@/components/FormField';
import { Icon } from '@/components/Icon';
import { safeNext, useAuth } from '@/lib/auth';
import { useSeo } from '@/lib/seo';

export default function LoginPage() {
  useSeo({ title: 'Iniciar sesión | ISP Cloud', description: 'Acceso al panel de ISP Cloud.', noindex: true, path: '/login' });
  const { status, login } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const next = safeNext(params.get('next'));
  const { data: setup, error: setupError, reload } = useApi(() => authApi.setup(), []);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [setupToken, setSetupToken] = useState(() => params.get('setup') ?? '');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  if (status === 'authenticated') return <Navigate to={next} replace />;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!email.trim() || !password) { setError('Escribe tu correo y tu contraseña.'); return; }
    setError(''); setSending(true);
    try {
      await login(email, password);
      navigate(next, { replace: true });
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'No se pudo iniciar sesión.');
      setPassword('');
    } finally {
      setSending(false);
    }
  }

  async function createFirstAdmin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    if (!setupToken.trim() || !name.trim() || !companyName.trim() || !email.trim() || password.length < 12) {
      setError('Completa todos los campos. Usa una contraseña de al menos 12 caracteres.');
      return;
    }
    setError(''); setSending(true);
    let accountCreated = false;
    try {
      await authApi.setupAdmin({ setupToken, name, companyName, email, password });
      accountCreated = true;
      await login(email, password);
      navigate(next, { replace: true });
    } catch (caught) {
      if (accountCreated) {
        await reload();
        setError('La empresa quedó creada. Inicia sesión con el correo y la contraseña que acabas de registrar.');
        setPassword('');
      } else {
        setError(caught instanceof ApiError ? caught.message : 'No se pudo crear la cuenta. Puedes corregir los datos e intentarlo otra vez.');
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="brand auth-brand"><span className="brand-mark"><Icon name="logo" size={20} /></span><span>ISP Cloud</span></div>
        {setupError?.unreachable ? <>
          <h1>Servidor no disponible</h1>
          <p className="muted">No se pudo conectar con el servidor de ISP Cloud. Revisa tu conexión e inténtalo otra vez.</p>
          <button className="btn btn-secondary" onClick={() => void reload()}><Icon name="refresh" size={15} />Reintentar</button>
        </> : setup?.setupRequired ? <>
          <h1>Configura tu empresa</h1>
          <p className="muted">Crea la cuenta administradora para empezar a usar ISP Cloud.</p>
          <form className="record-form" onSubmit={createFirstAdmin} noValidate>
            <Field label="Código de configuración"><input value={setupToken} onChange={event => setSetupToken(event.target.value.trim())} autoComplete="off" autoCapitalize="none" spellCheck={false} required /></Field>
            <Field label="Tu nombre"><input value={name} onChange={event => setName(event.target.value)} autoComplete="name" required /></Field>
            <Field label="Nombre de tu empresa"><input value={companyName} onChange={event => setCompanyName(event.target.value)} autoComplete="organization" required /></Field>
            <Field label="Correo"><input type="email" value={email} onChange={event => setEmail(event.target.value)} autoComplete="username" required /></Field>
            <Field label="Contraseña (mínimo 12 caracteres)"><input type="password" value={password} onChange={event => setPassword(event.target.value)} autoComplete="new-password" required /></Field>
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="btn btn-primary auth-submit" type="submit" disabled={sending}>{sending ? 'Creando cuenta…' : 'Crear empresa y entrar'}</button>
          </form>
        </> : <>
          <h1>Iniciar sesión</h1>
          <form className="record-form" onSubmit={submit} noValidate>
            <Field label="Correo">
              <input type="email" value={email} onChange={event => setEmail(event.target.value)} autoComplete="username" autoFocus required />
            </Field>
            <Field label="Contraseña">
              <input type="password" value={password} onChange={event => setPassword(event.target.value)} autoComplete="current-password" required />
            </Field>
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="btn btn-primary auth-submit" type="submit" disabled={sending}>{sending ? 'Entrando…' : 'Entrar'}</button>
          </form>
          <p className="muted small auth-help">¿Olvidaste tu contraseña? Pide a un administrador que te asigne una nueva.</p>
        </>}
      </div>
    </div>
  );
}

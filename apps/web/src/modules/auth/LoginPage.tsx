import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { authApi } from '@/api/auth';
import { ApiError } from '@/api/client';
import { useApi } from '@/api/useApi';
import { Field } from '@/components/FormField';
import { Icon } from '@/components/Icon';
import { safeNext, useAuth } from '@/lib/auth';
import { useSeo } from '@/lib/seo';

const CREATE_ADMIN = '.venv\\Scripts\\python -m app.cli create-admin --name "Tu nombre" --email tu@correo.com';

export default function LoginPage() {
  useSeo({ title: 'Iniciar sesión | ISP Cloud', description: 'Acceso al panel de ISP Cloud.', noindex: true, path: '/login' });
  const { status, login } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const next = safeNext(params.get('next'));
  const { data: setup, error: setupError, reload } = useApi(() => authApi.setup(), []);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="brand auth-brand"><span className="brand-mark"><Icon name="logo" size={20} /></span><span>ISP Cloud</span></div>
        {setupError?.unreachable ? <>
          <h1>Servidor no disponible</h1>
          <p className="muted">No se pudo conectar con el servidor de ISP Cloud. Revisa que el backend esté en marcha.</p>
          <button className="btn btn-secondary" onClick={() => void reload()}><Icon name="refresh" size={15} />Reintentar</button>
        </> : setup?.setupRequired ? <>
          <h1>Falta crear el primer administrador</h1>
          <p className="muted">Por seguridad se crea desde la consola del servidor, en la carpeta <code>backend</code>:</p>
          <pre className="code-block">{CREATE_ADMIN}</pre>
          <p className="muted small">Te pedirá la contraseña (mínimo 10 caracteres). Luego vuelve aquí.</p>
          <button className="btn btn-secondary" onClick={() => void reload()}><Icon name="refresh" size={15} />Ya lo creé</button>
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

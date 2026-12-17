import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Icon } from '@/components/Icon';
import { PasswordForm } from '@/components/PasswordForm';
import { useAuth } from '@/lib/auth';

/** Envuelve el panel: sin sesión lleva a /login y, al volver, regresa a la página pedida. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { status, refresh, user, setUser, logout } = useAuth();
  const location = useLocation();

  if (status === 'loading') return <div className="auth-page"><p className="muted" role="status">Comprobando la sesión…</p></div>;
  if (status === 'unreachable') return (
    <div className="auth-page"><div className="auth-card">
      <h1>Servidor no disponible</h1>
      <p className="muted">No se pudo conectar con el servidor de ISP Cloud para comprobar tu sesión.</p>
      <button className="btn btn-secondary" onClick={() => void refresh()}><Icon name="refresh" size={15} />Reintentar</button>
    </div></div>
  );
  if (status === 'anonymous') {
    const next = `${location.pathname}${location.search}`;
    return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />;
  }
  if (user?.mustChangePassword) return (
    <div className="auth-page"><div className="auth-card">
      <h1>Crea tu contraseña</h1>
      <p className="muted">Entraste con una contraseña temporal que otra persona conoce. Cámbiala por una que solo sepas tú para usar el panel.</p>
      <PasswordForm currentLabel="Contraseña temporal" onChanged={() => setUser({ ...user, mustChangePassword: false })} />
      <button className="btn btn-ghost btn-sm" onClick={() => void logout()}><Icon name="logOut" size={15} />Cerrar sesión</button>
    </div></div>
  );
  return <>{children}</>;
}

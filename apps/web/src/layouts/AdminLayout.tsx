import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Icon, type IconName } from '@/components/Icon';
import { ToastViewport } from '@/components/Toast';
import { useAuth } from '@/lib/auth';
import { initials } from '@/lib/format';
import { role as roleLabel } from '@/lib/labels';
import { useSeo } from '@/lib/seo';

const NAV: { to: string; label: string; icon: IconName }[] = [
  { to: '/admin', label: 'Resumen', icon: 'home' },
  { to: '/admin/clientes', label: 'Clientes', icon: 'users' },
  { to: '/admin/cobranza', label: 'Cobranza', icon: 'wallet' },
  { to: '/admin/tareas', label: 'Tareas', icon: 'calendar' },
  { to: '/admin/configuracion', label: 'Configuración', icon: 'settings' },
];

type Theme = 'light' | 'dark';
const THEME_KEY = 'isp-cloud-theme';

function useTheme() {
  const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem(THEME_KEY) as Theme | null) ?? 'light');
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);
  return [theme, () => setTheme(current => current === 'light' ? 'dark' : 'light')] as const;
}

/** Usuario con sesión: rol, acceso a su cuenta, tema y cierre de sesión. */
function UserMenu() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [theme, toggleTheme] = useTheme();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !ref.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [open]);

  if (!user) return null;
  async function signOut() {
    await logout();
    navigate('/login', { replace: true });
  }
  return (
    <div className="topbar-user" ref={ref}>
      <button className="user-button" onClick={() => setOpen(current => !current)} aria-expanded={open} aria-haspopup="menu" aria-label="Tu cuenta">
        <span className={`avatar ${roleLabel[user.role].tone}`} aria-hidden="true">{initials(user.name)}</span>
        <span className="topbar-user-name"><strong>{user.name}</strong><span>{roleLabel[user.role].label}</span></span>
      </button>
      {open && <div className="user-menu" role="menu">
        <div className="user-menu-head"><strong>{user.name}</strong><span>{user.email}</span></div>
        <Link role="menuitem" to="/admin/configuracion?seccion=cuenta" onClick={() => setOpen(false)}><Icon name="user" size={16} />Mi cuenta</Link>
        <button role="menuitem" onClick={toggleTheme}><Icon name={theme === 'light' ? 'moon' : 'sun'} size={16} />{theme === 'light' ? 'Modo oscuro' : 'Modo claro'}</button>
        <button role="menuitem" onClick={() => void signOut()}><Icon name="logOut" size={16} />Cerrar sesión</button>
      </div>}
    </div>
  );
}

export default function AdminLayout() {
  useSeo({ title: 'ISP Cloud | Administración', description: 'Panel privado.', noindex: true, path: '/admin' });
  // Con el rol Lectura, los estilos ocultan los controles marcados con `data-write`; el permiso lo aplica el servidor.
  const { can, user } = useAuth();
  const location = useLocation();

  return (
    <div className={`shell${can('operador') ? '' : ' read-only'}`}>
      {/* Barra lateral en escritorio; barra inferior al alcance del pulgar en el celular. */}
      <aside className="sidebar" aria-label="Navegación principal">
        <div className="brand"><span className="brand-mark"><Icon name="logo" size={20} /></span><span className="brand-text">ISP Cloud</span></div>
        <nav className="nav">
          {NAV.map(item => <NavLink key={item.to} to={item.to} end={item.to === '/admin'} className="nav-link"><Icon name={item.icon} /><span>{item.label}</span></NavLink>)}
        </nav>
      </aside>
      <div className="main">
        <header className="topbar"><strong className="topbar-company">{user?.company?.name ?? 'ISP Cloud'}</strong><UserMenu /></header>
        <main className="content" key={location.pathname}><Outlet /></main>
      </div>
      <ToastViewport />
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import GlobalSearch from '@/components/GlobalSearch';
import { Icon, type IconName } from '@/components/Icon';
import { ToastViewport } from '@/components/Toast';
import { useAuth } from '@/lib/auth';
import { useAccounts } from '@/lib/insights';
import { role as roleLabel } from '@/lib/labels';
import { useAppData } from '@/lib/useAppData';
import { initials, localDateInput } from '@/lib/format';
import { useSeo } from '@/lib/seo';
import { useMonitorStatus } from '@/api/monitoring';
import { LOCAL_DEMO_MODE } from '@/lib/runtime';

interface NavItem { to: string; label: string; icon: IconName; badge?: number }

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

/** Usuario con sesión en la barra superior: rol, acceso a su cuenta y cierre de sesión. */
function UserMenu() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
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
      <button className="user-button" onClick={() => setOpen(current => !current)} aria-expanded={open} aria-haspopup="menu">
        <span className={`avatar ${roleLabel[user.role].tone}`} aria-hidden="true">{initials(user.name)}</span>
        <span className="topbar-user-name"><strong>{user.name}</strong><span>{roleLabel[user.role].label}</span></span>
      </button>
      {open && <div className="user-menu" role="menu">
        <div className="user-menu-head"><strong>{user.name}</strong><span>{user.email}</span>{user.company && <span>{user.company.name}</span>}</div>
        <Link role="menuitem" to="/admin/configuracion" onClick={() => setOpen(false)}><Icon name="user" size={16} />Mi cuenta</Link>
        {LOCAL_DEMO_MODE ? <span className="user-menu-head muted">Modo local · datos de este navegador</span>
          : <button role="menuitem" onClick={() => void signOut()}><Icon name="logOut" size={16} />Cerrar sesión</button>}
      </div>}
    </div>
  );
}

export default function AdminLayout() {
  useSeo({ title: 'ISP Cloud | Administración', description: 'Panel privado.', noindex: true, path: '/admin' });
  // Con el rol Lectura, los estilos ocultan los controles marcados con `data-write`; el permiso lo aplica el servidor.
  const { can, user } = useAuth();
  const readOnly = !can('operador');
  const [theme, toggleTheme] = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  const accounts = useAccounts();
  const { tasks } = useAppData();
  const today = localDateInput();
  const { data: monitor, error: monitorError } = useMonitorStatus();
  const monitorLabel = LOCAL_DEMO_MODE ? 'modo local' : monitorError ? 'servidor sin respuesta' : !monitor ? 'consultando…' : monitor.running ? 'en marcha' : monitor.lastCycleAt ? 'detenido' : 'sin iniciar';
  const pendingCuts = accounts.filter(account => account.pendingCut).length;
  const todayTasks = tasks.filter(task => task.status !== 'completada' && task.dueDate <= today).length;

  useEffect(() => { setMenuOpen(false); }, [location.pathname]);

  // Monitoreo es el núcleo del producto.
  const monitoring: NavItem[] = import.meta.env.PROD ? [
    { to: '/admin', label: 'Estado de la red', icon: 'activity' },
  ] : [
    { to: '/admin', label: 'Estado de la red', icon: 'activity' },
    { to: '/admin/dispositivos', label: 'Dispositivos', icon: 'router' },
    { to: '/admin/eventos', label: 'Eventos', icon: 'history' },
    { to: '/admin/notificaciones', label: 'Notificaciones', icon: 'bell' },
  ];
  const ispAdmin: NavItem[] = [
    { to: '/admin/operacion', label: 'Resumen operativo', icon: 'home' },
    { to: '/admin/clientes', label: 'Clientes', icon: 'users' },
    { to: '/admin/conexiones', label: 'Conexiones', icon: 'cable' },
    { to: '/admin/cortes', label: 'Cortes', icon: 'power', badge: pendingCuts },
    { to: '/admin/tareas', label: 'Tareas', icon: 'calendar', badge: todayTasks },
    { to: '/admin/cobros', label: 'Facturas y pagos', icon: 'wallet' },
    { to: '/admin/finanzas', label: 'Finanzas', icon: 'signal' },
    { to: '/admin/planes', label: 'Planes', icon: 'layers' },
  ];
  const renderLink = (item: NavItem) => <NavLink key={item.to} to={item.to} end={item.to === '/admin'} className="nav-link">
    <Icon name={item.icon} /><span>{item.label}</span>{item.badge ? <span className="nav-badge">{item.badge}</span> : null}
  </NavLink>;

  return (
    <div className={`shell${menuOpen ? ' menu-open' : ''}${readOnly ? ' read-only' : ''}`}>
      <aside className="sidebar" aria-label="Navegación principal">
        <div className="brand"><span className="brand-mark"><Icon name="logo" size={20} /></span><span className="brand-text">ISP Cloud{user?.company && <small title={user.company.name}>{user.company.name}</small>}</span></div>
        <nav className="nav">
          <span className="nav-section">Monitoreo</span>
          {monitoring.map(renderLink)}
          <span className="nav-section">Administración ISP</span>
          {ispAdmin.map(renderLink)}
        </nav>
        <div className="sidebar-footer">
          <NavLink to="/admin" end className={`network-mode${monitor?.running ? '' : ' off'}`}
            title={LOCAL_DEMO_MODE ? 'El panel usa datos locales; no consulta equipos de red.' : monitor?.running ? 'El motor de monitoreo está chequeando los equipos' : 'El motor de monitoreo no está chequeando: los estados no son actuales'}>
            <span className="pulse" /> {LOCAL_DEMO_MODE ? 'Sistema: ' : 'Monitoreo: '}{monitorLabel}
          </NavLink>
          <button className="nav-link" onClick={toggleTheme}>
            <Icon name={theme === 'light' ? 'moon' : 'sun'} /><span>{theme === 'light' ? 'Modo oscuro' : 'Modo claro'}</span>
          </button>
          <NavLink to="/admin/configuracion" className="nav-link"><Icon name="settings" /><span>Configuración</span></NavLink>
          <NavLink to="/" className="nav-link"><Icon name="external" /><span>Sitio público</span></NavLink>
        </div>
      </aside>
      <button className="sidebar-scrim" aria-label="Cerrar menú" onClick={() => setMenuOpen(false)} tabIndex={menuOpen ? 0 : -1} />
      <div className="main">
        <header className="topbar">
          <button className="btn btn-ghost btn-icon menu-toggle" onClick={() => setMenuOpen(true)} aria-label="Abrir menú"><Icon name="menu" /></button>
          <GlobalSearch />
          <UserMenu />
        </header>
        <main className="content" key={location.pathname}><Outlet /></main>
      </div>
      <ToastViewport />
    </div>
  );
}

import { useSearchParams } from 'react-router-dom';
import { Icon } from '@/components/Icon';
import { PageHeader, Panel, Segmented, type SegmentOption } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { LOCAL_DEMO_MODE } from '@/lib/runtime';
import { AccountSection } from '@/modules/settings/AccountSection';
import { ActivitySection } from '@/modules/settings/ActivitySection';
import { UsersSection } from '@/modules/settings/UsersSection';

type Section = 'cuenta' | 'usuarios' | 'actividad';
const ALL: SegmentOption<Section>[] = [
  { value: 'cuenta', label: 'Mi cuenta' }, { value: 'usuarios', label: 'Usuarios' }, { value: 'actividad', label: 'Actividad' },
];

/** Cuenta propia (todos) y, para administradores, usuarios y registro de actividad. */
export default function SettingsPage() {
  return LOCAL_DEMO_MODE ? <LocalSettingsPage /> : <ConnectedSettingsPage />;
}

function LocalSettingsPage() {
  return <>
    <PageHeader title="Configuración" note="El panel se está ejecutando en modo local." />
    <Panel title="Sin cuentas ni servidor" icon="activity">
      <p className="muted">No necesitas iniciar sesión para usar esta versión. Los cambios del sistema se guardan en este navegador. Usuarios, contraseñas y registro central de actividad estarán disponibles al conectar el backend.</p>
    </Panel>
  </>;
}

function ConnectedSettingsPage() {
  const { can } = useAuth();
  // El registro de actividad todavía no existe en la versión de Cloudflare.
  const sections = ALL.filter(option => option.value === 'cuenta' || (can('admin') && (option.value === 'usuarios' || !import.meta.env.PROD)));
  const [params, setParams] = useSearchParams();
  const requested = params.get('seccion') as Section | null;
  const section: Section = sections.some(option => option.value === requested) ? requested! : 'cuenta';

  return <>
    <PageHeader title="Configuración" note={sections.length > 2 ? 'Tu cuenta, los usuarios del panel y el registro de actividad.' : sections.length > 1 ? 'Tu cuenta y los usuarios del panel.' : 'Tu cuenta y tu contraseña.'} />
    {sections.length > 1 && <div className="toolbar">
      <Segmented label="Sección" value={section} options={sections} onChange={value => setParams(value === 'cuenta' ? {} : { seccion: value }, { replace: true })} />
    </div>}
    {section === 'cuenta' && <AccountSection />}
    {section === 'usuarios' && <UsersSection />}
    {section === 'actividad' && <ActivitySection />}
  </>;
}

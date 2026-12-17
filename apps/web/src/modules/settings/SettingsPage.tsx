import { useSearchParams } from 'react-router-dom';
import { Icon } from '@/components/Icon';
import { PageHeader, Panel, Segmented, type SegmentOption } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { LOCAL_DEMO_MODE } from '@/lib/runtime';
import { AccountSection } from '@/modules/settings/AccountSection';
import { ActivitySection } from '@/modules/settings/ActivitySection';
import { CompaniesSection } from '@/modules/settings/CompaniesSection';
import { DataSection } from '@/modules/settings/DataSection';
import { UsersSection } from '@/modules/settings/UsersSection';

type Section = 'cuenta' | 'usuarios' | 'datos' | 'actividad' | 'empresas';
const ALL: SegmentOption<Section>[] = [
  { value: 'cuenta', label: 'Mi cuenta' }, { value: 'usuarios', label: 'Usuarios' }, { value: 'datos', label: 'Datos y respaldo' }, { value: 'actividad', label: 'Actividad' },
  { value: 'empresas', label: 'Empresas' },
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
  const { can, user } = useAuth();
  // En Cloudflare todavía no hay registro de actividad; el respaldo solo aplica a los datos en la nube.
  const hidden: Section = import.meta.env.PROD ? 'actividad' : 'datos';
  const sections = ALL.filter(option => option.value === 'empresas' ? user?.platformAdmin : option.value === 'cuenta' || (can('admin') && option.value !== hidden));
  const [params, setParams] = useSearchParams();
  const requested = params.get('seccion') as Section | null;
  const section: Section = sections.some(option => option.value === requested) ? requested! : 'cuenta';

  return <>
    <PageHeader title="Configuración" note={sections.length === 1 ? 'Tu cuenta y tu contraseña.' : import.meta.env.PROD ? 'Tu cuenta, los usuarios y los datos de la empresa.' : 'Tu cuenta, los usuarios del panel y el registro de actividad.'} />
    {sections.length > 1 && <div className="toolbar">
      <Segmented label="Sección" value={section} options={sections} onChange={value => setParams(value === 'cuenta' ? {} : { seccion: value }, { replace: true })} />
    </div>}
    {section === 'cuenta' && <AccountSection />}
    {section === 'usuarios' && <UsersSection />}
    {section === 'datos' && <DataSection />}
    {section === 'empresas' && <CompaniesSection />}
    {section === 'actividad' && <ActivitySection />}
  </>;
}

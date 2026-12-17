import { useSearchParams } from 'react-router-dom';
import { PageHeader, Segmented, type SegmentOption } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { AccountSection } from '@/modules/settings/AccountSection';
import { CompaniesSection } from '@/modules/settings/CompaniesSection';
import { CompanySection } from '@/modules/settings/CompanySection';
import { PlansSection } from '@/modules/settings/PlansSection';
import { UsersSection } from '@/modules/settings/UsersSection';

type Section = 'planes' | 'usuarios' | 'empresa' | 'cuenta' | 'empresas';

/** Los administradores configuran la empresa; los demás solo ven su cuenta. */
export default function SettingsPage() {
  const { can, user } = useAuth();
  const [params, setParams] = useSearchParams();
  const sections: SegmentOption<Section>[] = [
    ...(can('admin') ? [{ value: 'planes' as const, label: 'Planes' }, { value: 'usuarios' as const, label: 'Usuarios' }, { value: 'empresa' as const, label: 'Empresa' }] : []),
    { value: 'cuenta', label: 'Mi cuenta' },
    ...(user?.platformAdmin ? [{ value: 'empresas' as const, label: 'Plataforma' }] : []),
  ];
  const section = sections.find(option => option.value === params.get('seccion'))?.value ?? sections[0].value;

  return <>
    <PageHeader title="Configuración" />
    {sections.length > 1 && <Segmented label="Sección" value={section} options={sections} onChange={value => setParams({ seccion: value }, { replace: true })} />}
    {section === 'planes' && <PlansSection />}
    {section === 'usuarios' && <UsersSection />}
    {section === 'empresa' && <CompanySection />}
    {section === 'cuenta' && <AccountSection />}
    {section === 'empresas' && <CompaniesSection />}
  </>;
}

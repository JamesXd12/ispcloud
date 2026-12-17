import { PasswordForm } from '@/components/PasswordForm';
import { notify } from '@/components/Toast';
import { Badge, InfoList, Panel } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { formatUtc } from '@/lib/format';
import { role } from '@/lib/labels';

export function AccountSection() {
  const { user } = useAuth();
  if (!user) return null;
  return <div className="dash-grid notif-grid">
    <Panel title="Tu cuenta" icon="user">
      <InfoList items={[
        ['Nombre', user.name],
        ['Correo', user.email],
        ['Rol', <Badge key="role" tone={role[user.role].tone}>{role[user.role].label}</Badge>],
        ['Puede', role[user.role].description],
        ['Último inicio de sesión', user.lastLoginAt ? formatUtc(user.lastLoginAt) : '—'],
      ]} />
      <p className="muted small panel-note">Para cambiar tu nombre, correo o rol, pídeselo a un administrador.</p>
    </Panel>
    <Panel title="Cambiar contraseña" icon="lock">
      <PasswordForm onChanged={() => notify('Contraseña cambiada. Se cerraron tus sesiones en otros dispositivos.')} />
    </Panel>
  </div>;
}

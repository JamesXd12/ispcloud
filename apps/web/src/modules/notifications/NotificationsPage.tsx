import { useSearchParams } from 'react-router-dom';
import { LIVE_REFRESH_MS } from '@/api/monitoring';
import { notificationsApi } from '@/api/notifications';
import { useApi } from '@/api/useApi';
import { ApiErrorState } from '@/components/ApiErrorState';
import { Icon } from '@/components/Icon';
import { Badge, PageHeader, Panel, Segmented, type SegmentOption } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { timeAgo } from '@/lib/format';
import { whatsappStatus } from '@/lib/labels';
import { MessageHistory } from '@/modules/notifications/MessageHistory';
import { RecipientsSection } from '@/modules/notifications/RecipientsSection';
import { RulesSection } from '@/modules/notifications/RulesSection';
import { WhatsAppSettings } from '@/modules/notifications/WhatsAppSettings';
import type { NotifierStatus, WhatsAppConfig } from '@/types';
import { LOCAL_DEMO_MODE } from '@/lib/runtime';

type Section = 'whatsapp' | 'destinatarios' | 'plantillas' | 'historial';
const SECTIONS: SegmentOption<Section>[] = [
  { value: 'whatsapp', label: 'WhatsApp' }, { value: 'destinatarios', label: 'Destinatarios' },
  { value: 'plantillas', label: 'Plantillas' }, { value: 'historial', label: 'Historial' },
];

/**
 * Notificaciones por WhatsApp Cloud API: credenciales (guardadas cifradas en el backend),
 * destinatarios, plantilla aprobada por tipo de evento e historial de envíos.
 * El envío automático lo hace el proceso notificador del backend.
 */
export default function NotificationsPage() {
  return LOCAL_DEMO_MODE ? <LocalNotificationsPage /> : <ConnectedNotificationsPage />;
}

function LocalNotificationsPage() {
  return <>
    <PageHeader title="Notificaciones" note="Esta función requiere conectar el servicio de WhatsApp." />
    <Panel title="Disponible al conectar el backend" icon="activity">
      <p className="muted">El modo local no guarda credenciales de Meta ni envía mensajes. Puedes usar el resto del panel sin configurar servicios ni base de datos.</p>
    </Panel>
  </>;
}

function ConnectedNotificationsPage() {
  const [params, setParams] = useSearchParams();
  const { can } = useAuth();
  const requested = params.get('seccion') as Section | null;
  const section: Section = SECTIONS.some(option => option.value === requested) ? requested! : 'whatsapp';
  const { data: config, error, loading, reload } = useApi(() => notificationsApi.whatsapp(), []);
  const { data: status, reload: reloadStatus } = useApi(() => notificationsApi.status(), [], { refreshMs: LIVE_REFRESH_MS });
  // Tras guardar o probar se vuelve a pedir: así también se ve el estado que haya registrado el notificador.
  const refresh = () => { void reload(); void reloadStatus(); };

  return <>
    <PageHeader title="Notificaciones" note="Avisos por WhatsApp cuando un equipo se cae, se recupera o rinde mal." />
    {error && !config ? <ApiErrorState error={error} onRetry={reload} />
      : loading && !config ? <p className="muted small" role="status">Cargando notificaciones…</p>
      : config && <>
        <NotificationSummary config={config} status={status} />
        {config.enabled && status && !status.running && <div className="monitor-notice" role="status">
          <Icon name="alert" size={18} />
          <div>
            <strong>El notificador no está en marcha</strong>
            <p>Los avisos quedan en cola hasta que se inicie{status.lastRunAt ? ` (última actividad ${timeAgo(status.lastRunAt)})` : ''}: <code>python -m app.workers.notifier</code> (carpeta <code>backend/</code>).</p>
          </div>
        </div>}
        {!can('admin') && <p className="form-hint"><Icon name="lock" size={15} />Solo un administrador puede cambiar la configuración de WhatsApp, los destinatarios y las plantillas.</p>}
        <div className="toolbar">
          <Segmented label="Sección" value={section} options={SECTIONS} onChange={value => setParams(value === 'whatsapp' ? {} : { seccion: value }, { replace: true })} />
        </div>
        {section === 'whatsapp' && <WhatsAppSettings config={config} onChange={refresh} />}
        {section === 'destinatarios' && <RecipientsSection />}
        {section === 'plantillas' && <RulesSection />}
        {section === 'historial' && <MessageHistory onChange={() => void reloadStatus()} />}
      </>}
  </>;
}

function NotificationSummary({ config, status }: { config: WhatsAppConfig; status: NotifierStatus | null }) {
  const connection = whatsappStatus[config.status];
  return <dl className="stat-row notif-summary">
    <div className="stat"><dt>WhatsApp</dt><dd><Badge tone={connection.tone}>{connection.label}</Badge></dd></div>
    <div className="stat"><dt>Envío automático</dt><dd><Badge tone={config.enabled ? 'ok' : 'neutral'}>{config.enabled ? 'Activado' : 'Desactivado'}</Badge></dd></div>
    <div className="stat"><dt>Notificador</dt><dd><Badge tone={status?.running ? 'ok' : 'neutral'}>{!status ? '…' : status.running ? 'En marcha' : status.lastRunAt ? 'Detenido' : 'Sin iniciar'}</Badge></dd></div>
    <div className="stat"><dt>Enviados 24 h</dt><dd>{status?.sent24h ?? '—'}</dd></div>
    <div className={status?.failed24h ? 'stat tone-bad' : 'stat'}><dt>Fallidos 24 h</dt><dd>{status?.failed24h ?? '—'}</dd></div>
    <div className="stat"><dt>En cola</dt><dd>{status?.pending ?? '—'}</dd></div>
  </dl>;
}

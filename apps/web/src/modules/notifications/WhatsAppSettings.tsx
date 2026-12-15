import { useEffect, useState, type FormEvent } from 'react';
import { ApiError } from '@/api/client';
import { notificationsApi } from '@/api/notifications';
import { Field, formErrorMessage } from '@/components/FormField';
import { Icon } from '@/components/Icon';
import { ConfirmDialog } from '@/components/overlays';
import { notify } from '@/components/Toast';
import { Badge, InfoList, Panel } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { formatUtc } from '@/lib/format';
import { messageStatus, whatsappStatus } from '@/lib/labels';
import type { WhatsAppConfig } from '@/types';

interface FormState {
  enabled: boolean; phoneNumberId: string; wabaId: string; appId: string;
  accessToken: string; appSecret: string; verifyToken: string;
  cooldownMinutes: string; notifyMaintenance: boolean;
}

const fromConfig = (config: WhatsAppConfig): FormState => ({
  enabled: config.enabled, phoneNumberId: config.phoneNumberId ?? '', wabaId: config.wabaId ?? '', appId: config.appId ?? '',
  accessToken: '', appSecret: '', verifyToken: '', cooldownMinutes: String(config.cooldownMinutes), notifyMaintenance: config.notifyMaintenance,
});
const orNull = (value: string) => value.trim() || null;

/** Texto aleatorio para el verify token del webhook (se genera en el navegador, nunca sale de aquí sin guardarse). */
function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Credenciales de WhatsApp Cloud API. Los secretos solo se escriben: tras guardarlos,
 * la API devuelve únicamente sus últimos 4 caracteres. Dejar el campo vacío conserva el guardado.
 */
export function WhatsAppSettings({ config, onChange }: { config: WhatsAppConfig; onChange: () => void }) {
  const [form, setForm] = useState<FormState>(() => fromConfig(config));
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'save' | 'check' | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  useEffect(() => { setForm(fromConfig(config)); }, [config]);
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm(current => ({ ...current, [key]: value }));
  const input = (key: 'phoneNumberId' | 'wabaId' | 'appId' | 'accessToken' | 'appSecret' | 'verifyToken' | 'cooldownMinutes') => ({
    value: form[key], onChange: (event: { target: { value: string } }) => set(key, event.target.value),
  });
  const dirty = JSON.stringify(form) !== JSON.stringify(fromConfig(config));

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(''); setFields({}); setBusy('save');
    try {
      await notificationsApi.saveWhatsapp({
        enabled: form.enabled, phoneNumberId: orNull(form.phoneNumberId), wabaId: orNull(form.wabaId), appId: orNull(form.appId),
        accessToken: orNull(form.accessToken), appSecret: orNull(form.appSecret), verifyToken: orNull(form.verifyToken),
        cooldownMinutes: Number(form.cooldownMinutes) || 0, notifyMaintenance: form.notifyMaintenance,
      });
      notify('Configuración de WhatsApp guardada');
      onChange();
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : null;
      setFields(apiError?.fields ?? {});
      setError(formErrorMessage(apiError?.fields ?? {}, apiError?.message ?? 'No se pudo guardar.'));
    } finally {
      setBusy(null);
    }
  }

  async function check() {
    setBusy('check');
    try {
      const result = await notificationsApi.checkConnection();
      notify(result.status === 'ok' ? 'Conexión con WhatsApp correcta' : 'WhatsApp respondió con un error', result.status === 'ok' ? 'ok' : 'bad');
      onChange();
    } catch (caught) {
      notify(caught instanceof ApiError ? caught.message : 'No se pudo probar la conexión.', 'bad');
    } finally {
      setBusy(null);
    }
  }

  async function clear() {
    try {
      await notificationsApi.clearCredentials();
      notify('Credenciales borradas');
      onChange();
    } catch (caught) {
      notify(caught instanceof ApiError ? caught.message : 'No se pudieron borrar.', 'bad');
    }
  }

  const connection = whatsappStatus[config.status];
  const canEdit = useAuth().can('admin');
  const canCheck = config.hasAccessToken && !!config.phoneNumberId;

  return <div className="dash-grid notif-grid">
    <Panel title="Credenciales de Meta" icon="key">
      <form className="record-form" onSubmit={save} noValidate>
        <fieldset className="plain-fieldset" disabled={!canEdit}>
        <p className="muted small notif-intro">Datos de tu app en Meta for Developers → WhatsApp → Configuración de la API. Se guardan cifrados en el servidor de ISP Cloud y nunca se vuelven a mostrar completos.</p>
        <div className="form-grid">
          <Field label="Phone Number ID" error={fields.phoneNumberId}><input className="mono" inputMode="numeric" autoComplete="off" {...input('phoneNumberId')} /></Field>
          <Field label="WABA ID" optional error={fields.wabaId} hint="Necesario para listar tus plantillas."><input className="mono" inputMode="numeric" autoComplete="off" {...input('wabaId')} /></Field>
        </div>
        <Field label="App ID" optional error={fields.appId}><input className="mono" inputMode="numeric" autoComplete="off" {...input('appId')} /></Field>
        <Field label="Token de acceso" error={fields.accessToken}
          hint={config.hasAccessToken ? <>Guardado: <span className="mono">{config.accessTokenHint}</span>. Escribe uno nuevo solo para reemplazarlo.</> : 'Usa un token permanente de un usuario del sistema.'}>
          <input type="password" className="mono" autoComplete="new-password" placeholder={config.hasAccessToken ? 'Sin cambios' : 'EAA…'} {...input('accessToken')} />
        </Field>
        <Field label="App Secret" optional error={fields.appSecret}
          hint={config.hasAppSecret ? 'Guardado. Escribe uno nuevo solo para reemplazarlo.' : 'Necesario para aceptar los avisos de entrega del webhook.'}>
          <input type="password" className="mono" autoComplete="new-password" placeholder={config.hasAppSecret ? 'Sin cambios' : ''} {...input('appSecret')} />
        </Field>
        <Field label="Verify token del webhook" optional error={fields.verifyToken}
          hint={config.hasVerifyToken ? <>Guardado: <span className="mono">{config.verifyTokenHint}</span>.</> : 'El mismo texto que pongas en Meta al configurar el webhook.'}>
          <span className="input-with-action">
            <input className="mono" autoComplete="off" placeholder={config.hasVerifyToken ? 'Sin cambios' : ''} {...input('verifyToken')} />
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => set('verifyToken', randomToken())}>Generar</button>
          </span>
        </Field>
        <div className="form-grid">
          <Field label="Pausa entre avisos repetidos (min)" error={fields.cooldownMinutes} hint="Mismo equipo y mismo tipo de evento. 0 = sin pausa.">
            <input type="number" min={0} max={1440} {...input('cooldownMinutes')} />
          </Field>
          <div />
        </div>
        <label className="check-row"><input type="checkbox" checked={form.notifyMaintenance} onChange={event => set('notifyMaintenance', event.target.checked)} />Avisar también de equipos en mantenimiento</label>
        <label className="check-row"><input type="checkbox" checked={form.enabled} onChange={event => set('enabled', event.target.checked)} />Enviar notificaciones automáticas</label>
        </fieldset>
        {error && <p className="form-error" role="alert">{error}</p>}
        {canEdit && <footer className="form-footer">
          {(config.hasAccessToken || config.hasAppSecret || config.hasVerifyToken) &&
            <button type="button" className="btn btn-ghost danger-text" onClick={() => setConfirmClear(true)}><Icon name="trash" size={15} />Borrar credenciales</button>}
          <button className="btn btn-primary" type="submit" disabled={busy !== null || !dirty}>{busy === 'save' ? 'Guardando…' : 'Guardar'}</button>
        </footer>}
      </form>
    </Panel>

    <div className="dash-side">
      <Panel title="Conexión" icon="plug" action={<Badge tone={connection.tone}>{connection.label}</Badge>}>
        {config.status === 'ok' && <InfoList items={[
          ['Número', config.displayPhoneNumber ?? '—'], ['Nombre verificado', config.verifiedName ?? '—'],
          ['Comprobado', config.checkedAt ? formatUtc(config.checkedAt) : '—'], ['API', config.apiVersion],
        ]} />}
        {config.status === 'error' && <p className="form-error">{config.statusMessage}</p>}
        {config.status === 'unchecked' && <p className="muted small">{canCheck ? 'Aún no se ha probado con estas credenciales.' : 'Guarda el Phone Number ID y el token para poder probar la conexión.'}</p>}
        {canEdit && <button className="btn btn-secondary btn-sm panel-button" onClick={() => void check()} disabled={!canCheck || busy !== null || dirty}
          title={dirty ? 'Guarda los cambios antes de probar' : undefined}>
          <Icon name="refresh" size={15} />{busy === 'check' ? 'Probando…' : 'Probar conexión'}
        </button>}
        {canEdit && dirty && canCheck && <p className="form-hint">Guarda los cambios antes de probar.</p>}
      </Panel>

      {canEdit && <TestMessagePanel enabled={canCheck} />}

      <Panel title="Webhook" icon="external">
        <p className="muted small">Meta avisa aquí si cada mensaje se entregó o se leyó. Requiere una dirección HTTPS pública.</p>
        <InfoList items={[
          ['URL de devolución', config.webhookUrl ? <span className="mono break">{config.webhookUrl}</span>
            : <span className="muted">Define <span className="mono">ISP_PUBLIC_BASE_URL</span> en el backend. Ruta: <span className="mono break">{config.webhookPath}</span></span>],
          ['Verify token', config.hasVerifyToken ? 'Guardado' : 'Sin definir'],
          ['App Secret (firma)', config.hasAppSecret ? 'Guardado' : 'Sin definir: los avisos de entrega se ignoran'],
          ['Campo a suscribir', <span className="mono">messages</span>],
        ]} />
      </Panel>

      {config.secretKeySource === 'file' && <p className="form-hint warn"><Icon name="alert" size={15} />La clave de cifrado se generó en <span className="mono">backend/.secret_key</span>. En producción define <span className="mono">ISP_SECRET_KEY</span> y guárdala aparte.</p>}
    </div>

    {confirmClear && <ConfirmDialog title="Borrar credenciales" confirmLabel="Borrar" onConfirm={() => void clear()} onClose={() => setConfirmClear(false)}
      text="Se borrarán el token de acceso, el App Secret y el verify token, y se desactivará el envío automático. Los IDs, destinatarios y plantillas se conservan." />}
  </div>;
}

/** Envía una plantilla en el momento (no pasa por la cola) para comprobar el número y la plantilla. */
function TestMessagePanel({ enabled }: { enabled: boolean }) {
  const [to, setTo] = useState('');
  const [template, setTemplate] = useState('hello_world');
  const [language, setLanguage] = useState('en_US');
  const [values, setValues] = useState('');
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSending(true); setResult(null); setFields({});
    try {
      const message = await notificationsApi.sendTest({
        to, templateName: template.trim(), language: language.trim(),
        parameters: values.split('\n').map(value => value.trim()).filter(Boolean),
      });
      setResult(message.status === 'sent'
        ? { ok: true, text: `${messageStatus.sent.label}: WhatsApp aceptó el mensaje. Revisa el teléfono.` }
        : { ok: false, text: message.error ?? 'WhatsApp no aceptó el mensaje.' });
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : null;
      setFields(apiError?.fields ?? {});
      setResult({ ok: false, text: formErrorMessage(apiError?.fields ?? {}, apiError?.message ?? 'No se pudo enviar.') });
    } finally {
      setSending(false);
    }
  }

  return <Panel title="Mensaje de prueba" icon="send">
    <form className="record-form" onSubmit={send} noValidate>
      <Field label="Enviar a" error={fields.to} hint="En modo de prueba de Meta, el número debe estar en la lista de destinatarios permitidos.">
        <input value={to} onChange={event => setTo(event.target.value)} placeholder="099 123 4567" inputMode="tel" autoComplete="off" />
      </Field>
      <div className="form-grid">
        <Field label="Plantilla" error={fields.templateName}><input className="mono" value={template} onChange={event => setTemplate(event.target.value)} /></Field>
        <Field label="Idioma" error={fields.language}><input className="mono" value={language} onChange={event => setLanguage(event.target.value)} /></Field>
      </div>
      <Field label="Valores de {{1}}, {{2}}…" optional hint="Uno por línea. hello_world no lleva variables.">
        <textarea rows={2} value={values} onChange={event => setValues(event.target.value)} />
      </Field>
      {result && <p className={result.ok ? 'form-success' : 'form-error'} role="status">{result.text}</p>}
      <footer className="form-footer">
        <button className="btn btn-secondary" type="submit" disabled={!enabled || sending || !to.trim()}><Icon name="send" size={15} />{sending ? 'Enviando…' : 'Enviar prueba'}</button>
      </footer>
    </form>
  </Panel>;
}

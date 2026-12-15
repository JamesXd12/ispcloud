import { useEffect, useState, type FormEvent } from 'react';
import { ApiError } from '@/api/client';
import { notificationsApi } from '@/api/notifications';
import { useApi } from '@/api/useApi';
import { ApiErrorState } from '@/components/ApiErrorState';
import { Field, formErrorMessage } from '@/components/FormField';
import { Icon } from '@/components/Icon';
import { Modal } from '@/components/overlays';
import { notify } from '@/components/Toast';
import { Badge, Panel } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { deviceEventTypes, deviceKind, eventType, eventTypeGroups } from '@/lib/labels';
import type { DeviceKind, EventType, MetaTemplate, NotificationRule, TemplateVariable } from '@/types';

/**
 * Plantilla aprobada por Meta para cada tipo de evento. Un evento sin plantilla no se notifica.
 * Meta numera las variables del cuerpo {{1}}, {{2}}…; aquí se elige qué dato de ISP Cloud va en cada una.
 */
export function RulesSection() {
  const { data: rules, error, loading, reload } = useApi(() => notificationsApi.rules(), []);
  const { data: recipients } = useApi(() => notificationsApi.recipients(), []);
  const { data: variables } = useApi(() => notificationsApi.variables(), []);
  const [editing, setEditing] = useState<NotificationRule | null>(null);
  const canEdit = useAuth().can('admin');

  if (error && !rules) return <ApiErrorState error={error} onRetry={reload} />;
  if (loading && !rules) return <p className="muted small" role="status">Cargando plantillas…</p>;
  const byType = new Map((rules ?? []).map(rule => [rule.eventType, rule]));
  const subscribers = (type: EventType) => (recipients ?? []).filter(recipient => recipient.enabled && recipient.eventTypes.includes(type)).length;
  const variableLabel = (name: string) => variables?.find(variable => variable.name === name)?.label ?? name;

  return <>
    <p className="muted small section-intro">Las alertas que envía la empresa deben usar plantillas aprobadas por Meta (categoría Utilidad). Créalas en el Administrador de WhatsApp y luego asígnalas aquí.</p>
    <div className="rule-groups">
      {eventTypeGroups.map(group => <Panel key={group.label} title={group.label} flush>
        <ul className="rule-list">
          {group.types.map(type => {
            const rule = byType.get(type);
            const count = subscribers(type);
            return <li key={type}>
              <span className="rule-icon"><Icon name={eventType[type].icon} size={16} /></span>
              <div className="rule-main">
                <strong>{eventType[type].label}</strong>
                {rule?.configured
                  ? <span><span className="mono">{rule.templateName}</span> · {rule.language}
                    {rule.variables.length > 0 && <> · {rule.variables.map((name, index) => `{{${index + 1}}} ${variableLabel(name)}`).join(', ')}</>}
                    {rule.deviceKinds.length > 0 && <> · solo {rule.deviceKinds.map(kind => deviceKind[kind].label).join(', ')}</>}</span>
                  : <span>Sin plantilla: este evento no se notifica.</span>}
                {rule?.configured && rule.enabled && count === 0 && <span className="rule-warn"><Icon name="alert" size={13} /> Ningún destinatario activo lo recibe.</span>}
              </div>
              <div className="rule-side">
                {rule?.configured && <Badge tone={rule.enabled ? 'ok' : 'neutral'}>{rule.enabled ? `Activa · ${count} dest.` : 'En pausa'}</Badge>}
                {canEdit && <button className="btn btn-secondary btn-sm" onClick={() => rule && setEditing(rule)}>{rule?.configured ? 'Editar' : 'Asignar plantilla'}</button>}
              </div>
            </li>;
          })}
        </ul>
      </Panel>)}
    </div>
    {editing && <RuleForm rule={editing} variables={variables ?? []} onClose={() => setEditing(null)} onSaved={() => void reload()} />}
  </>;
}

/** Cuerpo de la plantilla con cada {{n}} reemplazado por el nombre del dato que irá ahí. */
function preview(body: string, slots: string[], label: (name: string) => string) {
  return body.replace(/\{\{(\d+)\}\}/g, (match, number: string) => {
    const name = slots[Number(number) - 1];
    return name ? `[${label(name)}]` : `${match} (sin asignar)`;
  });
}

function RuleForm({ rule, variables, onClose, onSaved }: { rule: NotificationRule; variables: TemplateVariable[]; onClose: () => void; onSaved: () => void }) {
  const [templateName, setTemplateName] = useState(rule.templateName ?? '');
  const [language, setLanguage] = useState(rule.language ?? 'es');
  const [slots, setSlots] = useState<string[]>(rule.configured ? rule.variables : rule.suggestedVariables);
  const [kinds, setKinds] = useState<DeviceKind[]>(rule.deviceKinds);
  const [enabled, setEnabled] = useState(rule.configured ? rule.enabled : true);
  const [templates, setTemplates] = useState<MetaTemplate[] | null>(null);
  const [templatesError, setTemplatesError] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const isDeviceEvent = deviceEventTypes.includes(rule.eventType);
  const label = (name: string) => variables.find(variable => variable.name === name)?.label ?? name;

  useEffect(() => {
    notificationsApi.metaTemplates()
      .then(setTemplates)
      .catch(caught => setTemplatesError(caught instanceof ApiError ? caught.message : 'No se pudieron cargar las plantillas de Meta.'));
  }, []);

  const selected = templates?.find(template => template.name === templateName && template.language === language);

  function pickTemplate(value: string) {
    const [name, lang] = value.split('|');
    setTemplateName(name); setLanguage(lang);
    const template = templates?.find(item => item.name === name && item.language === lang);
    if (template) {
      // Ajusta los espacios a los {{n}} de la plantilla, conservando lo ya elegido.
      setSlots(current => Array.from({ length: template.parameterCount }, (_, index) => current[index] ?? rule.suggestedVariables[index] ?? 'nombre_equipo'));
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFields({}); setError(''); setSaving(true);
    try {
      await notificationsApi.saveRule(rule.eventType, { enabled, templateName: templateName.trim(), language: language.trim(), variables: slots, deviceKinds: isDeviceEvent ? kinds : [] });
      notify(`Plantilla de «${eventType[rule.eventType].label}» guardada`);
      onSaved(); onClose();
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : null;
      setFields(apiError?.fields ?? {});
      setError(formErrorMessage(apiError?.fields ?? {}, apiError?.message ?? 'No se pudo guardar.'));
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    try {
      await notificationsApi.removeRule(rule.eventType);
      notify('Plantilla quitada: este evento ya no se notifica');
      onSaved(); onClose();
    } catch (caught) {
      notify(caught instanceof ApiError ? caught.message : 'No se pudo quitar.', 'bad');
    }
  }

  const approved = (templates ?? []).filter(template => template.status === 'APPROVED');
  const others = (templates ?? []).filter(template => template.status !== 'APPROVED');

  return <Modal title={eventType[rule.eventType].label} subtitle="Plantilla de WhatsApp" onClose={onClose}>
    <form className="record-form" onSubmit={submit} noValidate>
      {templates && templates.length > 0 && <Field label="Plantilla de tu cuenta de Meta">
        <select value={selected ? `${selected.name}|${selected.language}` : ''} onChange={event => pickTemplate(event.target.value)}>
          <option value="">Elegir…</option>
          {approved.map(template => <option key={`${template.name}|${template.language}`} value={`${template.name}|${template.language}`}>{template.name} · {template.language} ({template.parameterCount} variables)</option>)}
          {others.map(template => <option key={`${template.name}|${template.language}`} value={`${template.name}|${template.language}`} disabled>{template.name} · {template.language} — {template.status}</option>)}
        </select>
      </Field>}
      {templatesError && <p className="form-hint">{templatesError} Puedes escribir el nombre a mano.</p>}
      <div className="form-grid">
        <Field label="Nombre de la plantilla" error={fields.templateName}><input className="mono" value={templateName} onChange={event => setTemplateName(event.target.value)} placeholder="alerta_equipo_caido" /></Field>
        <Field label="Idioma" error={fields.language} hint="Código exacto de Meta: es, es_MX, en_US…"><input className="mono" value={language} onChange={event => setLanguage(event.target.value)} /></Field>
      </div>

      <fieldset className="check-groups">
        <legend>Variables del mensaje</legend>
        {slots.length === 0 && <p className="muted small">Sin variables: la plantilla se envía tal cual.</p>}
        {slots.map((name, index) => <div key={index} className="slot-row">
          <span className="mono slot-number">{`{{${index + 1}}}`}</span>
          <select aria-label={`Variable ${index + 1}`} value={name} onChange={event => setSlots(current => current.map((item, i) => i === index ? event.target.value : item))}>
            {variables.map(variable => <option key={variable.name} value={variable.name}>{variable.label}</option>)}
          </select>
          <button type="button" className="btn btn-ghost btn-icon" aria-label={`Quitar variable ${index + 1}`} onClick={() => setSlots(current => current.filter((_, i) => i !== index))}><Icon name="x" size={15} /></button>
        </div>)}
        {slots.length < 10 && <button type="button" className="btn btn-ghost btn-sm slot-add" onClick={() => setSlots(current => [...current, rule.suggestedVariables[current.length] ?? 'nombre_equipo'])}><Icon name="plus" size={14} />Agregar variable</button>}
        {fields.variables && <span className="field-error" role="alert">{fields.variables}</span>}
      </fieldset>

      {selected?.body && <div className="template-preview">
        <span className="muted small">Así se verá (cuerpo aprobado por Meta):</span>
        <p>{preview(selected.body, slots, label)}</p>
        {selected.parameterCount !== slots.length && <p className="form-hint warn"><Icon name="alert" size={14} />La plantilla tiene {selected.parameterCount} variables y aquí hay {slots.length}: Meta rechazará el envío.</p>}
      </div>}

      {isDeviceEvent && <fieldset className="check-groups">
        <legend>Tipos de equipo</legend>
        <div className="check-inline">
          {(Object.keys(deviceKind) as DeviceKind[]).map(kind => <label key={kind} className="check-row">
            <input type="checkbox" checked={kinds.includes(kind)} onChange={() => setKinds(current => current.includes(kind) ? current.filter(item => item !== kind) : [...current, kind])} />{deviceKind[kind].label}
          </label>)}
        </div>
        <span className="field-hint">Ninguno marcado = todos los equipos.</span>
      </fieldset>}

      <label className="check-row"><input type="checkbox" checked={enabled} onChange={event => setEnabled(event.target.checked)} />Notificar este evento</label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <footer className="form-footer">
        {rule.configured && <button type="button" className="btn btn-ghost danger-text footer-start" onClick={() => void remove()}><Icon name="trash" size={15} />Quitar plantilla</button>}
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancelar</button>
        <button className="btn btn-primary" type="submit" disabled={saving || !templateName.trim()}>{saving ? 'Guardando…' : 'Guardar'}</button>
      </footer>
    </form>
  </Modal>;
}

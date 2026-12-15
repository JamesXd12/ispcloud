/** Acceso a `/api/notifications/*`. Los envíos automáticos los hace el notificador del backend. */
import { apiRequest } from '@/api/client';
import type {
  EventType, MessageStatus, MetaTemplate, NotificationMessage, NotificationRecipient, NotificationRecipientInput,
  NotificationRule, NotificationRuleInput, NotifierStatus, TemplateVariable, WhatsAppConfig, WhatsAppConfigInput,
} from '@/types';

const base = '/api/notifications';
const id = (value: string | number) => encodeURIComponent(String(value));

export const notificationsApi = {
  status: () => apiRequest<NotifierStatus>(`${base}/status`),
  whatsapp: () => apiRequest<WhatsAppConfig>(`${base}/whatsapp`),
  saveWhatsapp: (input: WhatsAppConfigInput) => apiRequest<WhatsAppConfig>(`${base}/whatsapp`, { method: 'PUT', body: input }),
  clearCredentials: () => apiRequest<WhatsAppConfig>(`${base}/whatsapp/credentials`, { method: 'DELETE' }),
  checkConnection: () => apiRequest<WhatsAppConfig>(`${base}/whatsapp/check`, { method: 'POST' }),
  sendTest: (input: { to: string; templateName: string; language: string; parameters: string[] }) =>
    apiRequest<NotificationMessage>(`${base}/whatsapp/test-message`, { method: 'POST', body: input }),
  metaTemplates: () => apiRequest<MetaTemplate[]>(`${base}/whatsapp/templates`),
  variables: () => apiRequest<TemplateVariable[]>(`${base}/variables`),
  recipients: () => apiRequest<NotificationRecipient[]>(`${base}/recipients`),
  createRecipient: (input: NotificationRecipientInput) => apiRequest<NotificationRecipient>(`${base}/recipients`, { method: 'POST', body: input }),
  updateRecipient: (recipientId: string, input: NotificationRecipientInput) =>
    apiRequest<NotificationRecipient>(`${base}/recipients/${id(recipientId)}`, { method: 'PUT', body: input }),
  removeRecipient: (recipientId: string) => apiRequest<void>(`${base}/recipients/${id(recipientId)}`, { method: 'DELETE' }),
  rules: () => apiRequest<NotificationRule[]>(`${base}/rules`),
  saveRule: (eventType: EventType, input: NotificationRuleInput) => apiRequest<NotificationRule[]>(`${base}/rules/${eventType}`, { method: 'PUT', body: input }),
  removeRule: (eventType: EventType) => apiRequest<NotificationRule[]>(`${base}/rules/${eventType}`, { method: 'DELETE' }),
  messages: (filters: { limit?: number; beforeId?: number; status?: MessageStatus } = {}) => apiRequest<NotificationMessage[]>(`${base}/messages`, {
    query: { limit: filters.limit ? String(filters.limit) : undefined, beforeId: filters.beforeId ? String(filters.beforeId) : undefined, status: filters.status },
  }),
  retry: (messageId: number) => apiRequest<NotificationMessage>(`${base}/messages/${id(messageId)}/retry`, { method: 'POST' }),
};

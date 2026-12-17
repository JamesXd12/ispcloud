import { apiRequest } from '@/api/client';
import type { AuditEntry, AuthUser, Company, UserInput } from '@/types';

/** Sesión: la cookie la pone y la quita el backend (HttpOnly); el frontend nunca ve el token. */
export const authApi = {
  setup: () => apiRequest<{ setupRequired: boolean }>('/api/auth/setup'),
  setupAdmin: (input: { setupToken: string; name: string; companyName: string; email: string; password: string }) =>
    apiRequest<{ created: boolean }>('/api/auth/setup', { method: 'POST', body: input }),
  me: () => apiRequest<AuthUser>('/api/auth/me'),
  login: (email: string, password: string) => apiRequest<AuthUser>('/api/auth/login', { method: 'POST', body: { email, password } }),
  logout: () => apiRequest<void>('/api/auth/logout', { method: 'POST' }),
  changePassword: (currentPassword: string, newPassword: string) =>
    apiRequest<void>('/api/auth/password', { method: 'POST', body: { currentPassword, newPassword } }),
};

export const usersApi = {
  list: () => apiRequest<AuthUser[]>('/api/users'),
  create: (input: UserInput) => apiRequest<AuthUser>('/api/users', { method: 'POST', body: input }),
  update: (id: string, input: UserInput) => apiRequest<AuthUser>(`/api/users/${id}`, { method: 'PUT', body: input }),
  resetPassword: (id: string, password: string) => apiRequest<void>(`/api/users/${id}/password`, { method: 'POST', body: { password } }),
};

/** Empresas de la plataforma; la API solo responde a quien la administra. */
export const companiesApi = {
  list: () => apiRequest<Company[]>('/api/platform/companies'),
  create: (input: { companyName: string; name: string; email: string; password: string }) =>
    apiRequest<Company>('/api/platform/companies', { method: 'POST', body: input }),
  update: (id: string, input: { companyName: string; active: boolean }) => apiRequest<Company>(`/api/platform/companies/${id}`, { method: 'PUT', body: input }),
};

export const auditApi = {
  list: (query: { limit?: number; beforeId?: number; action?: string; userId?: string } = {}) => apiRequest<AuditEntry[]>('/api/audit', {
    query: { limit: query.limit?.toString(), beforeId: query.beforeId?.toString(), action: query.action, userId: query.userId },
  }),
};

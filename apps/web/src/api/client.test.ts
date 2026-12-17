import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, UNREACHABLE_MESSAGE, apiRequest } from '@/api/client';

const respond = (status: number, body?: unknown) =>
  vi.fn().mockResolvedValue(new Response(body === undefined ? null : JSON.stringify(body), { status }));

afterEach(() => vi.unstubAllGlobals());

async function failure(promise: Promise<unknown>) {
  try { await promise; } catch (error) { return error as ApiError; }
  throw new Error('se esperaba un error');
}

describe('apiRequest', () => {
  it('envía JSON y omite parámetros vacíos de la consulta', async () => {
    const fetchMock = respond(200, [{ id: 1 }]);
    vi.stubGlobal('fetch', fetchMock);
    await expect(apiRequest('/api/customers', { query: { limit: '10', beforeId: undefined, type: '' } })).resolves.toEqual([{ id: 1 }]);
    expect(fetchMock).toHaveBeenCalledWith('/api/customers?limit=10', expect.objectContaining({ method: 'GET', body: undefined }));

    vi.stubGlobal('fetch', respond(201, { ok: true }));
    await apiRequest('/api/customers', { method: 'POST', body: { name: 'Rosa' } });
    expect(vi.mocked(fetch).mock.calls[0][1]).toMatchObject({ body: '{"name":"Rosa"}', headers: { 'Content-Type': 'application/json' } });
  });

  it('204 no intenta leer cuerpo', async () => {
    vi.stubGlobal('fetch', respond(204));
    await expect(apiRequest('/api/customers/1', { method: 'DELETE' })).resolves.toBeUndefined();
  });

  it('errores de validación conservan el mensaje y los campos', async () => {
    vi.stubGlobal('fetch', respond(422, { detail: 'Revisa los datos.', fields: { phone: 'Teléfono no válido.' } }));
    const error = await failure(apiRequest('/api/customers', { method: 'POST', body: {} }));
    expect(error).toBeInstanceOf(ApiError);
    expect([error.message, error.status, error.fields, error.unreachable]).toEqual(['Revisa los datos.', 422, { phone: 'Teléfono no válido.' }, false]);
  });

  it('servidor apagado: fallo de red o 502/503/504 del proxy', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    let error = await failure(apiRequest('/api/health'));
    expect([error.status, error.unreachable, error.message]).toEqual([0, true, UNREACHABLE_MESSAGE]);

    vi.stubGlobal('fetch', respond(503, { detail: 'texto del proxy' }));
    error = await failure(apiRequest('/api/health'));
    expect([error.unreachable, error.message]).toEqual([true, UNREACHABLE_MESSAGE]);
  });

  it('error sin detalle legible', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>', { status: 500 })));
    const error = await failure(apiRequest('/api/health'));
    expect([error.message, error.unreachable]).toEqual(['Error del servidor (500).', false]);
  });
});

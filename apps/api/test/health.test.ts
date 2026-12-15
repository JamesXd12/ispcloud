import { describe, expect, it } from 'vitest';
import app from '../src/index';

describe('GET /api/health', () => {
  it('reports a healthy database', async () => {
    const response = await app.request('/api/health', {}, {
      DB: { prepare: () => ({ first: async () => ({ ok: 1 }) }) } as unknown as D1Database,
      FILES: {} as R2Bucket, ASSETS: {} as Fetcher,
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: 'ok', database: 'connected' });
  });

  it('returns a service error when D1 is unavailable', async () => {
    const response = await app.request('/api/health', {}, {
      DB: { prepare: () => ({ first: async () => { throw new Error('offline'); } }) } as unknown as D1Database,
      FILES: {} as R2Bucket, ASSETS: {} as Fetcher,
    });
    expect(response.status).toBe(503);
  });
});

import { Hono } from 'hono';
import type { HealthResponse } from '@isp-cloud/shared-types';

export interface Env {
  DB: D1Database;
  FILES: R2Bucket;
  ASSETS: Fetcher;
}

const app = new Hono<{ Bindings: Env }>();

app.get('/api/health', async (context) => {
  try {
    await context.env.DB.prepare('SELECT 1').first();
    const response: HealthResponse = { status: 'ok', service: 'isp-cloud-api', database: 'connected' };
    return context.json(response);
  } catch {
    return context.json({ error: { code: 'DATABASE_UNAVAILABLE', message: 'La base de datos no está disponible.' } }, 503);
  }
});

app.notFound((context) => context.json({ error: { code: 'NOT_FOUND', message: 'Ruta no encontrada.' } }, 404));

export default app;

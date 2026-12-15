import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, fileURLToPath(new URL('../..', import.meta.url)), '');
  const backendEnabled = env.VITE_USE_BACKEND === 'true';
  const apiTarget = env.VITE_API_TARGET || 'http://127.0.0.1:8787';
  return {
    envDir: fileURLToPath(new URL('../..', import.meta.url)),
    plugins: [react()],
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    // Pruebas del frontend: solo lógica en src/ (entorno Node, sin navegador).
    test: { include: ['src/**/*.test.ts'] },
    server: {
      // El backend es opcional. Por defecto `npm run dev` funciona solo con el navegador.
      watch: { ignored: ['**/backend/**', '**/dist/**'] },
      ...(backendEnabled ? { proxy: {
        '/api': {
          target: apiTarget,
          changeOrigin: true,
          configure: proxy => proxy.on('error', (_error, _request, response) => {
            if ('writeHead' in response && !response.headersSent) {
              response.writeHead(503, { 'Content-Type': 'application/json' });
              response.end(JSON.stringify({ detail: 'El servidor de ISP Cloud no está disponible.' }));
            }
          }),
        },
      } } : {}),
    },
  };
});

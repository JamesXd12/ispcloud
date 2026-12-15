# ISP Cloud

Plataforma local para proveedores de internet. Incluye monitoreo e inventario de red, y administración de clientes, conexiones, cortes, cobros, finanzas, planes y tareas. El modo de desarrollo funciona desde el navegador sin iniciar sesión, backend ni base de datos.

## Uso local

Desde la raíz del proyecto (la primera vez, instala las dependencias):

```bash
npm install
npm run dev
```

Abre http://localhost:5173/admin. No necesitas contraseña ni levantar servicios adicionales. Los cambios se guardan en el navegador actual y no se sincronizan con otros equipos.

El modo local permite gestionar los datos de ejemplo y el inventario de dispositivos desde el navegador. El monitoreo no consulta equipos ni muestra métricas en vivo. WhatsApp no guarda credenciales ni envía mensajes; usuarios y actividad central requieren el backend.

## Backend opcional

Cuando quieras activar la API, usuarios y monitoreo real, crea `.env.local` en la raíz del proyecto con:

```env
VITE_USE_BACKEND=true
VITE_API_TARGET=http://127.0.0.1:8000
```

El backend FastAPI existente sigue disponible en `backend/README.md`. La API Cloudflare en `apps/api` es un scaffold opcional: requiere levantar Wrangler por separado con `npm run dev:api`, y apuntar `VITE_API_TARGET=http://127.0.0.1:8787`. La primera ruta funcional es `/api/health`; todavía no migra clientes ni datos administrativos. El modo `npm run dev` por sí solo sigue siendo local y no requiere servicios.

## Estructura cloud gradual

- `apps/web`: frontend React existente.
- `apps/api`: Worker con Hono, bindings locales de D1/R2 y assets estáticos.
- `packages/database`: esquema inicial Drizzle y migraciones D1.
- `packages/shared-types`: contratos compartidos entre web y API.

La configuración de producción usa identificadores marcadores. Reemplázalos solo al provisionar recursos Cloudflare. No hay despliegue ni credenciales configuradas. El agente Python, autenticación SaaS, R2 privado y migración funcional de módulos quedan para siguientes fases.

## Documentación

`AGENTS.md`, `ARCHITECTURE.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, `backend/README.md` y `docs/`.

Stack: React 18, TypeScript, Vite, Hono y Workers; el backend opcional heredado usa Python, FastAPI, SQLAlchemy y Alembic.

# Arquitectura

Dos piezas: una SPA en React (`src/`) y una API en Python (`backend/`). La arquitectura objetivo completa (motor de monitoreo, notificaciones, autenticación, próximas fases) está en `docs/architecture/roadmap.md`.

## Frontend (`src/`)
- **API:** `src/api/` habla con el backend (`apiRequest`, `ApiError` con errores por campo y detección de servidor caído, hook `useApi`). Lo usan Estado de la red, Dispositivos, Eventos y Notificaciones; `useApi` admite `refreshMs` para las vistas en vivo (15 s).
- **Datos de demo:** tipos en `src/types/index.ts`, valores iniciales en `src/data/mock.ts` y acceso mediante `src/lib/repository.ts` (persistencia local). Lo usan los módulos de Administración ISP.
- **Lógica:** reglas derivadas en `src/lib/insights.ts` (saldos, pendiente de corte), flujo de corte en `src/lib/cutActions.ts`, utilidades en `src/lib/`.
- **Integraciones:** `src/integrations/` expone `network` (estado de conexión de clientes, suspender, reconectar). Hoy está **sin conectar**: no inventa estados y las suspensiones solo se registran.
- **Sesión:** `src/lib/auth.tsx` (`AuthProvider`, `useAuth().can(rol)`) consulta `/api/auth/me`; `modules/auth/RequireAuth` protege `/admin`. La cookie es HttpOnly: el frontend nunca maneja el token. Un 401 de cualquier petición devuelve al inicio de sesión.
- **Presentación:** `src/components/` (genérica) y `src/modules/`: `monitoring/`, `devices/`, `events/` y `notifications/` (Monitoreo), `auth/` y `settings/` (sistema) y `admin/*` (Administración ISP).

Flujo: `main.tsx` → `BrowserRouter` → `AuthProvider` → `App.tsx` (rutas) → `RequireAuth` → `AdminLayout` (panel) o `Landing` (público) → página del módulo → componentes de UI.

## Backend (`backend/`)
FastAPI + SQLAlchemy + Alembic. Cada módulo de `app/modules/` separa `models` (tablas), `schemas` (validación y JSON camelCase), `service` (reglas de negocio) y `router` (HTTP). Todas las tablas llevan `tenant_id`; `core/tenancy.py` lo toma del usuario con sesión, así que toda ruta con datos exige sesión. Los permisos por rol se declaran en cada ruta con `require_role` (`modules/auth/deps.py`) y las acciones se anotan en `modules/audit`. Ver `docs/modules/auth.md`. Ver `backend/README.md`.

El **motor de monitoreo** (`app/workers/monitor.py`) es un proceso aparte: hace ping a los equipos, guarda mediciones, cambia estados, abre y cierra incidentes y registra eventos en la misma base. La API solo lee esos datos (`/api/monitoring/*`, `/api/events`). Ver `docs/modules/monitoring.md`.

El **notificador** (`app/workers/notifier.py`) es otro proceso: toma los eventos nuevos, aplica plantillas, destinatarios, tiempo de espera y antirrepetición, y envía por WhatsApp Cloud API con reintentos. Las credenciales se guardan cifradas (`core/crypto.py`) y nunca llegan completas al frontend. Ver `docs/modules/notifications.md`.

Detalles: `docs/architecture/`.

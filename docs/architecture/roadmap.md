# Hoja de ruta y arquitectura objetivo

ISP Cloud empieza como plataforma de **monitoreo de red** y crece hacia un administrador ISP completo. Este documento describe la arquitectura acordada; lo que todavía no existe está marcado como tal.

## Fases
| Fase | Contenido | Estado |
|---|---|---|
| 1–2 | Auditoría y arquitectura | Hecha |
| 3 | Navegación Monitoreo / Administración ISP, módulos administrativos en `modules/admin/`, retiro de estados simulados | Hecha |
| 4 | Backend con CRUD real de dispositivos; listado y ficha de dispositivo; dashboard de estado | Hecha |
| 5 | Motor de monitoreo (ICMP: latencia, pérdida, disponibilidad, caídas, recuperación, incidentes y eventos), dashboard en vivo e historial de eventos | Hecha |
| 6 | Notificaciones por WhatsApp Cloud API (configuración cifrada, prueba de conexión, destinatarios, plantillas con variables, historial, antirrepetición, tiempo de espera, reintentos, webhook firmado) | Hecha |
| 7 | Pruebas (pytest 51 con ~95 % de cobertura, Vitest 22), correcciones y documentación | Hecha |
| Antes de desplegar | Autenticación (sesiones en cookie HttpOnly), roles (admin, operador, lectura), usuarios y registro de actividad — ver `docs/modules/auth.md` | Hecha |
| Siguiente | Permisos por rol en Administración ISP cuando pase al backend; retención del registro de actividad; doble factor | Pendiente |

## Migración Cloudflare (en progreso)

La aplicación local existente se conserva. `npm run dev` no requiere API ni base de datos. La nueva estructura inicia en `apps/web`, `apps/api` (Hono/Workers), `packages/database` (Drizzle/D1) y `packages/shared-types`.

| Fase | Contenido | Estado |
|---|---|---|
| C1 | Monorepo npm y traslado del frontend sin rediseño | Hecha |
| C2 | Worker Hono, endpoint `/api/health`, assets SPA, base D1 y despliegue con Workers Builds | Hecha |
| C3 | Esquema inicial con tenant, usuarios, membresías, sesiones, sedes, equipos y agentes | Hecha (migración D1 inicial generada; aislamiento probado con dos empresas) |
| C4 | Sesiones seguras, creación del primer administrador y aislamiento de datos por tenant | Inicial, con gestión de usuarios y de empresas; falta recuperación de cuenta por correo |
| C5 | Persistencia D1 de clientes, planes, conexiones, pagos, tareas y finanzas | Inicial, como documento de datos por tenant; falta normalizar tablas y añadir CRUD de facturas |
| C6 | Agente Python con conexión HTTPS saliente desde la LAN | Pendiente |
| C7 | Archivos privados en R2 y notificaciones Meta seguras | Pendiente |

Cloudflare tiene el Worker `ispcloud` y una base D1 `ispcloud`. Workers Builds instala dependencias desde la raíz del monorepo, verifica frontend y API, y aplica migraciones antes de desplegar usando `apps/api/wrangler.jsonc`. La publicación usa autenticación y el código de configuración permite crear solo la primera cuenta. Archivos permanecen en IndexedDB local; R2 requiere habilitar una suscripción en el panel. El agente Python y los endpoints de monitoreo real siguen pendientes.

## Estructura objetivo
```
apps/web/src/              frontend existente (React + TS)
  modules/monitoring/      estado de la red, alertas (hecho)
  modules/devices/         dispositivos y ficha (hecho)
  modules/events/          historial de eventos (hecho)
  modules/notifications/   WhatsApp, destinatarios, plantillas, historial (hecho)
  modules/auth/            inicio de sesión y protección del panel (hecho)
  modules/settings/        mi cuenta, usuarios, actividad (hecho)
  modules/admin/           administración ISP (clientes, cortes, cobros, finanzas, planes, tareas)
  api/                     cliente HTTP hacia el backend (hecho; refresco periódico)
apps/api/                  Worker Hono (fase cloud en progreso)
packages/database/         esquema Drizzle para D1
packages/shared-types/     contratos TypeScript compartidos
backend/                   API heredada Python (FastAPI + SQLAlchemy + Alembic) — ver backend/README.md
  app/core/                configuración, base de datos, tenant, cifrado (hecho)
  app/modules/             devices, monitoring, events, notifications, auth, audit (hechos)
  workers/monitor.py       ciclo de ping → muestras → cambios de estado → eventos (hecho)
  workers/notifier.py      eventos → plantillas y destinatarios → WhatsApp (hecho)
```

## Decisiones
- **Base de datos:** SQLite en desarrollo, PostgreSQL en producción, mismo código vía SQLAlchemy. `tenant_id` en todas las tablas desde el inicio.
- **Procesos independientes:** API, `monitor` y `notifier` comparten la base de datos; la tabla `events` sirve de cola (sin Redis por ahora). El monitoreo sigue funcionando con el navegador cerrado.
- **Ubicación del monitor:** los equipos suelen tener IP privadas, así que el motor de monitoreo debe correr dentro de la red del ISP (o con VPN), no solo en la nube.
- **Tiempo real:** consulta periódica cada 15 s. El motor mide cada 30 s, así que un WebSocket no daría datos más frescos; se reconsiderará si baja el intervalo o crece el número de usuarios simultáneos.
- **WhatsApp:** las alertas iniciadas por la empresa requieren plantillas aprobadas por Meta; las variables de ISP Cloud (`{{nombre_equipo}}`, `{{ip}}`…) se asignan a los parámetros `{{1}}`, `{{2}}`… de la plantilla. Credenciales cifradas en el backend, mostradas enmascaradas. El webhook de entrega necesita URL HTTPS pública.
- **Integraciones futuras:** SNMP, API de RouterOS y API de fabricantes de OLT como adaptadores del backend (contratos de referencia en `src/integrations/types.ts`).
- **Autenticación:** sesiones en el servidor con cookie HttpOnly en vez de JWT, para poder cerrarlas al instante (desactivar usuario, cambio de contraseña). Primer administrador solo por consola. Los permisos se aplican en el backend; el frontend solo oculta botones.
- **Sin datos inventados:** ninguna vista de monitoreo muestra cifras sin mediciones reales.

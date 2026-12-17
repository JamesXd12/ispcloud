# AGENTS.md

Instrucciones permanentes para agentes de IA (Claude Code, Cursor, Windsurf). Léelo antes de modificar el proyecto.

## 1. Qué es ISP Cloud
Plataforma local para proveedores de internet, enfocada en monitoreo de red y administración ISP. El desarrollo arranca sin backend ni base de datos con `npm run dev`; el panel local se abre en `/admin`. El backend es opcional y se activa expresamente. Plan por fases en `docs/architecture/roadmap.md`.

## 2. Tecnologías
- **Frontend (`apps/web/`):** React 18, TypeScript estricto, Vite, React Router 6, CSS plano (`apps/web/src/styles.css`), Vitest para la lógica. Sin librerías de UI ni de estado.
- **API Cloudflare (`apps/api/`):** Workers + Hono. Es opcional para el modo local; `npm run dev` inicia únicamente el frontend.
- **Datos cloud (`packages/database/`):** Drizzle ORM y esquema/migraciones para D1. **Tipos compartidos:** `packages/shared-types/`.
- **Backend heredado opcional (`backend/`):** Python, FastAPI, SQLAlchemy 2, Alembic, pytest. Ver `backend/README.md`.
- En este equipo `node` no está en el PATH: usa la ruta de fnm de `.claude/launch.json`. El backend se ejecuta con `backend\.venv\Scripts\python`.

## 3. Organización
```
apps/web/src/
  api/          cliente HTTP con modo local del navegador y modo backend opcional, recursos y hook useApi
  types/        interfaces TypeScript centralizadas (index.ts)
  data/         datos simulados (mock.ts, fechas relativas a hoy)
  lib/          repositorio demo, reglas derivadas (insights), acciones de corte, etiquetas, formatos, seo, validación
  integrations/ fachada de red para acciones en MikroTik/OLT — hoy sin conectar, no inventa estados
  components/   UI reutilizable: tabla, badges, panel, filtros, iconos, modal/drawer, toasts, formularios
  layouts/      AdminLayout (sidebar + barra superior + Outlet, noindex, tema claro/oscuro)
  pages/        páginas públicas (Landing)
  modules/<m>/  una carpeta por módulo de monitoreo (monitoring, devices, events, notifications) y de sistema (auth, settings)
  modules/admin/<m>/ módulos de Administración ISP (overview, customers, connections, cuts, tasks, billing, finance, plans)
apps/web/public/ robots.txt, sitemap.xml
apps/api/       Worker Hono y configuración Wrangler
packages/database/ esquema Drizzle y migraciones D1
packages/shared-types/ contratos TypeScript compartidos
docs/           documentación técnica
backend/
  app/core/     configuración, base de datos, tenant
  app/modules/<m>/  models / schemas / service / router por módulo (devices, events, monitoring, notifications, auth, audit)
  app/cli.py    consola: create-admin, set-password
  migrations/   Alembic
  tests/        pytest
```
Alias del frontend: `@/` apunta a `apps/web/src/`.

## 4. Módulos
| Módulo | Ruta | Grupo | Responsabilidad |
|---|---|---|---|
| monitoring | `/admin` | Monitoreo | Estado de la red en vivo: resumen, alertas activas y eventos recientes del motor de monitoreo |
| events | `/admin/eventos` | Monitoreo | Historial de eventos filtrable |
| notifications | `/admin/notificaciones` | Monitoreo | Avisos por WhatsApp Cloud API: credenciales, destinatarios, plantillas por tipo de evento e historial |
| devices | `/admin/dispositivos` | Monitoreo | Inventario de dispositivos en localStorage; el backend puede habilitarse después |
| admin/connections | `/admin/conexiones` | Administración ISP | Conexiones de clientes y registro de equipos de red |
| admin/overview | `/admin/operacion` | Administración ISP | Resumen del día, indicadores, agenda y pendientes de corte |
| admin/customers | `/admin/clientes` | Administración ISP | Listado con filtros y panel lateral de detalle |
| admin/customers detail | `/admin/clientes/:customerId` | Administración ISP | Expediente del cliente: resumen, notas, fotos, documentos, ubicación con mapa, cobros, tareas e historial |
| admin/cuts | `/admin/cortes` | Administración ISP | Por cortar, pagos pendientes, suspendidos, historial |
| admin/tasks | `/admin/tareas` | Administración ISP | Tareas operativas en lista por día o tablero |
| admin/billing | `/admin/cobros` | Administración ISP | Facturas (mensualidades y sueltas), saldos y pagos |
| admin/finance | `/admin/finanzas` | Administración ISP | Resumen (entró/salió/quedó), movimientos unificados y caja del día |
| admin/plans | `/admin/planes` | Administración ISP | Catálogo de planes |
| auth | `/login` | Público | En local no pide credenciales; con backend habilitado usa sesión de servidor |
| settings | `/admin/configuracion` | Sistema | En local explica el almacenamiento del navegador; conectado muestra cuenta, usuarios y actividad |

Detalle en `docs/modules/`.

## 5. Agregar una funcionalidad
1. Define o amplía tipos de interfaz en `apps/web/src/types/index.ts`; para contratos de API compartidos, usa `packages/shared-types/`.
2. Por ahora el uso normal es local: persiste datos en el navegador y no requiere base de datos. Si se decide conectar API, entonces los datos de monitoreo/infraestructura van al backend con migración, pruebas y cliente en `src/api/`.
3. Crea o edita la página en `apps/web/src/modules/<m>/` (o `apps/web/src/modules/admin/<m>/` si es administrativa).
4. Registra la ruta en `apps/web/src/App.tsx` y el enlace en `apps/web/src/layouts/AdminLayout.tsx`.
5. Actualiza `docs/modules/<m>.md`, `docs/architecture/routing.md`, `backend/README.md` (si cambia la API) y `CHANGELOG.md`.
6. Verifica: `npm test` (Vitest), `npm run build` (tsc + vite build), y en `backend/` `pytest` y `alembic check`. Agrega pruebas para cada regla nueva; ver `docs/conventions/testing.md`.

## 6. Componentes reutilizables
Si un patrón aparece en dos módulos, muévelo a `src/components/`. Componentes pequeños, con props tipadas y sin acceso directo a `data/`.

## 7. Sistema de diseño
Colores y espaciado viven como variables CSS en `:root` de `src/styles.css` (con variante oscura en `:root[data-theme='dark']`). No uses colores sueltos. Iconos solo desde `components/Icon.tsx`; textos y tonos de estados en `lib/labels.ts`.

## 7.1 Integraciones
Las páginas nunca hablan con equipos de red directamente: usan `network` de `src/integrations`. Ver `docs/architecture/integrations.md`. Ver `docs/conventions/design-system.md`.

## 8. Convenciones
Nombres descriptivos, imports ordenados (react, terceros, `@/`), sin duplicación, funciones complejas documentadas. Ver `docs/conventions/`.

## 9. Implementado vs simulado
- **Modo normal de desarrollo (local):** `npm run dev` inicia Vite sin API ni base de datos. El acceso al panel es directo, los dispositivos se guardan en `localStorage`, y los módulos administrativos conservan sus propios datos locales. Eventos comienzan vacíos; estados, latencia y disponibilidad de red no se inventan. WhatsApp, usuarios de servidor y actividad central explican que requieren backend; no almacenan secretos ni envían mensajes desde el modo local.
- **Migración Cloudflare en progreso:** Worker Hono desplegado con assets y D1; Workers Builds compila y migra desde `main`. El primer administrador se crea con código de un solo uso, contraseña PBKDF2 y sesión segura; los datos administrativos se guardan como JSON limitado por el tenant de la sesión. Esto aún no es CRUD relacional normalizado. Los administradores gestionan usuarios con rol en Configuración, y los cambios simultáneos se combinan por registro (`lib/mergeChanges.ts`). No hay restablecimiento por correo, registro de actividad en el Worker, integración real de monitoreo ni archivos remotos en R2. Presenta solo esas capacidades iniciales como disponibles.
- **Backend opcional:** API FastAPI, base de datos y migraciones; inventario real de dispositivos y monitoreo ICMP; sesiones con roles, auditoría y WhatsApp Cloud API. Para activarlo, define `VITE_USE_BACKEND=true` en `.env.local` y sigue `backend/README.md`.
- **Implementado (frontend):** rutas, layout con sidebar y modo oscuro, tablas con orden y paginación, dashboard con indicadores derivados, búsqueda global Ctrl+K (con teclado), listado de clientes con filtros combinables por estado/IP/router/OLT/modelo/zona/plan/tipo/identificadores/etiqueta y panel lateral, ficha del cliente, regla "pendiente de corte" en `lib/insights.ts`, suspensión/reconexión con motivo e historial, tareas con tipos/estados/prioridad en lista o tablero, finanzas con resumen mensual, libro único de movimientos (pagos + otros ingresos + gastos) exportable a CSV y cierres diarios de caja, creación y edición de clientes/conexiones/pagos/tareas, expediente del cliente (notas, fotos y documentos guardados en IndexedDB, ubicación con mapa OpenStreetMap e historial), avisos (toasts), validación de celular ecuatoriano/cédula/RUC/IP, SEO por página, robots.txt, sitemap.xml, Open Graph y JSON-LD en la landing, `noindex` en `/admin`.
- **Datos de ejemplo:** registros iniciales en `src/data/mock.ts`; los cambios solo persisten en el navegador actual. Ingresos derivados de pagos registrados, egresos y cierres de caja son datos demo locales. Los archivos del expediente viven solo en el navegador (IndexedDB).
- **Facturación interna:** mensualidades generadas a mano por mes, facturas sueltas, anulación sin pagos, vencimiento y saldos (`lib/billing.ts`); importación y exportación de clientes en CSV (`lib/customerCsv.ts`). No son comprobantes del SRI.
- **Varias empresas (Cloudflare):** datos y usuarios separados por empresa; el administrador de la plataforma las crea y suspende sin ver sus registros. Toda ruta nueva de la API filtra por la empresa de la sesión y se prueba con dos empresas. Ver `docs/modules/companies.md`.
- **Rol Lectura:** todo control que guarde datos en los módulos administrativos lleva `data-write`.
- **Sin conectar (no se simula):** estado de la conexión de cada cliente y potencia RX no se muestran (el monitoreo mide equipos del inventario, no clientes); suspender/reconectar solo registran el cambio en ISP Cloud y avisan que debe aplicarse en el equipo (`integrations/disconnectedGateway.ts`). No inventes estados de red ni métricas de monitoreo.
- **No existe:** doble factor, recuperación de contraseña por correo, permisos por rol en módulos administrativos, tablas relacionales CRUD para módulos administrativos (el estado del panel se persiste como JSON con límite de tamaño), SNMP y monitoreo por API de RouterOS/OLT, WebSocket (se usa refresco periódico), evento de disponibilidad reducida, mensajes de WhatsApp de texto libre u otros canales de aviso, conexión real con MikroTik/OLT (solo contratos y plantillas en `integrations/`), eliminación de clientes/conexiones/pagos, soporte/tickets, almacenamiento de archivos en servidor, planificación de rutas, emisión real de facturas, integración contable/SRI, conciliación bancaria, pasarela de pago, cortes automáticos, pruebas automáticas de componentes React o de extremo a extremo (las del frontend cubren solo la lógica de `lib/` y `api/`).

## 10. Limitaciones
- Es una SPA: los meta tags se aplican con JavaScript. Para SEO robusto de la landing conviene prerenderizar (SSG/SSR).
- `noindex` en el panel se refuerza con `Disallow: /admin` en robots.txt. El modo local no requiere sesión y solo guarda datos en este navegador; no usarlo como almacenamiento multiusuario. Con backend habilitado, antes de exponerlo: HTTPS, `ISP_COOKIE_SECURE=true`, `ISP_SECRET_KEY` propia y `ISP_CORS_ORIGINS` con el dominio real.
- Las conexiones de clientes eligen equipo entre los de ejemplo (`mock.ts`), o los registrados en Conexiones → Equipos de red, no del inventario monitoreado.
- `sitemap.xml` y `og:url` usan el dominio provisional `isp-cloud.example.com`; reemplázalo.
- No hay imagen Open Graph (`og:image`).
- En modo local no se sincroniza entre usuarios ni dispositivos; `localStorage` no es almacenamiento de producción. En Cloudflare los cambios de otros llegan al volver a la pestaña o cada minuto.
- Los datos de cada empresa caben en un JSON de 800 KB: con varios cientos de clientes facturados cada mes se llena en alrededor de un año. Antes hay que pasar a tablas relacionales.

## Mantenimiento de la documentación
Al agregar, eliminar o modificar un módulo, actualiza su documento y `CHANGELOG.md`. No documentes lo que no existe.

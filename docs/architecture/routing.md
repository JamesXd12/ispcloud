# Rutas
| Ruta | Componente | Grupo | Indexable |
|---|---|---|---|
| `/` | `pages/Landing` | Público | Sí |
| `/login` | `modules/auth/LoginPage` (en modo local vuelve al panel; con backend usa sesión) | Público | No |
| `/admin` | `modules/monitoring/NetworkStatusPage` | Monitoreo | No |
| `/admin/dispositivos` | `modules/devices/DevicesPage` (`?tipo=` filtro por tipo) | Monitoreo | No |
| `/admin/dispositivos/:deviceId` | `modules/devices/DeviceDetailPage` | Monitoreo | No |
| `/admin/eventos` | `modules/events/EventsPage` (`?filtro=caidas\|rendimiento\|sistema`) | Monitoreo | No |
| `/admin/notificaciones` | `modules/notifications/NotificationsPage` (`?seccion=whatsapp\|destinatarios\|plantillas\|historial`) | Monitoreo | No |
| `/admin/operacion` | `modules/admin/overview/AdminOverviewPage` | Administración ISP | No |
| `/admin/clientes` | `modules/admin/customers/CustomersPage` (`?estado=` filtro, `?ver=<id>` abre el panel lateral; filtros frecuentes visibles y técnicos en “Más filtros”) | Administración ISP | No |
| `/admin/clientes/:customerId` | `modules/admin/customers/CustomerDetailPage` (`?seccion=` pestaña del expediente) | Administración ISP | No |
| `/admin/conexiones` | `modules/admin/connections/ConnectionsPage` | Administración ISP | No |
| `/admin/cortes` | `modules/admin/cuts/CutsPage` (`?vista=por-cortar\|por-pagar\|suspendidos\|historial`) | Administración ISP | No |
| `/admin/tareas` | `modules/admin/tasks/TasksPage` | Administración ISP | No |
| `/admin/cobros` | `modules/admin/billing/CollectionsPage` (`?vista=pagos`) | Administración ISP | No |
| `/admin/finanzas` | `modules/admin/finance/FinancePage` (`?vista=movimientos\|caja`; `ingresos`/`egresos` abren Movimientos filtrado) | Administración ISP | No |
| `/admin/planes` | `modules/admin/plans/PlansPage` | Administración ISP | No |
| `/admin/configuracion` | `modules/settings/SettingsPage` (`?seccion=cuenta\|usuarios\|actividad`; usuarios y actividad solo para administradores) | Sistema | No |

Redirecciones por compatibilidad: `/admin/red` y `/admin/servicios` → `/admin/conexiones`, `/admin/facturacion` y `/admin/pagos` → `/admin/cobros`; cualquier otra ruta bajo `/admin` vuelve al inicio (`/admin`, Estado de la red).

Las rutas `/admin/*` cuelgan de `AdminLayout` y aplican `noindex,nofollow`. En desarrollo local no requieren sesión; con backend se exige sesión mediante `RequireAuth`. La barra lateral agrupa Monitoreo y Administración ISP, y la barra superior incluye búsqueda y tema oscuro.

Por defecto, los datos de dispositivos usan `localStorage` y monitoreo/eventos no inventan resultados. Para usar la API y proxy de Vite, configura `VITE_USE_BACKEND=true` en `.env.local` y arranca el backend por separado.

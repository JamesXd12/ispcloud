# Rutas
## Panel
| Ruta | Componente | Parámetros |
|---|---|---|
| `/` | `pages/Landing` | Pública, indexable |
| `/login` | `modules/auth/LoginPage` | `?next=` |
| `/admin` | `modules/admin/overview/OverviewPage` | |
| `/admin/clientes` | `modules/admin/customers/CustomersPage` | `?ver=activo\|cortado\|deuda` |
| `/admin/clientes/:customerId` | `modules/admin/customers/CustomerDetailPage` | |
| `/admin/cobranza` | `modules/admin/billing/BillingPage` | `?ver=facturas\|pagos` |
| `/admin/tareas` | `modules/admin/tasks/TasksPage` | |
| `/admin/configuracion` | `modules/settings/SettingsPage` | `?seccion=planes\|usuarios\|empresa\|cuenta\|empresas` |

Redirecciones de versiones anteriores: `cobros`, `cortes`, `facturacion` y `pagos` → Cobranza; `planes` → Configuración; el resto → Resumen. `/admin/*` exige sesión (`RequireAuth`) y aplica `noindex`.

## API (`apps/api`)
Todas exigen sesión y filtran por su empresa, salvo las de acceso. **Lectura** solo puede usar `GET`.

| Recurso | Operaciones |
|---|---|
| `/api/dashboard` | `GET` |
| `/api/customers` | `GET`, `POST`, `POST /import`, `GET` `PATCH` `DELETE /:id` |
| `/api/invoices` | `GET ?period=AAAA-MM`, `POST` (cobro suelto), `GET` `POST /monthly`, `DELETE /:id` |
| `/api/payments` | `GET ?month=AAAA-MM`, `POST`, `DELETE /:id` (administrador) |
| `/api/tasks` | `GET ?status=abiertas\|completada`, `POST`, `PATCH` `DELETE /:id` |
| `/api/plans` | `GET`; `POST`, `PUT` `DELETE /:id` (administrador) |
| `/api/company` | `GET`; `PUT` (administrador) |
| `/api/users`, `/api/auth/*`, `/api/platform/companies` | Ver `docs/modules/auth.md` y `companies.md` |
| `/api/health` | `GET`, sin sesión |

Los errores responden `{ detail, fields? }`; `fields` trae el mensaje de cada campo del formulario.

# AGENTS.md

Instrucciones permanentes para agentes de IA (Claude Code, Cursor, Windsurf). Léelo antes de modificar el proyecto.

## 1. Qué es ISP Cloud
Beta 0.1 de administración para ISP pequeños que están empezando: clientes, cobranza y tareas. Varias empresas comparten la instalación con datos separados. Prioridad: pocas opciones, claras y usables desde el celular. No agregues módulos sin que se pidan.

## 2. Tecnologías
- **Panel (`apps/web/`):** React 18, TypeScript estricto, Vite, React Router 6, CSS plano (`src/styles.css`). Sin librerías de UI ni de estado. Alias `@/` → `apps/web/src/`.
- **API (`apps/api/`):** Cloudflare Worker con Hono y D1.
- **Datos (`packages/database/`):** esquema Drizzle y migraciones SQL escritas a mano (con su entrada en `meta/_journal.json`). **Contratos:** `packages/shared-types/`.
- **`backend/`:** backend Python archivado. No está conectado; no lo modifiques salvo que se pida.
- En este equipo `node` no está en el PATH: usa la ruta de fnm de `.claude/launch.json`.

## 3. Organización
```
apps/web/src/
  api/          cliente HTTP, recursos y hook useApi
  components/   UI reutilizable: ui, FormDialog, formularios, filas de listas, iconos, avisos
  layouts/      AdminLayout (barra lateral; inferior en el celular)
  lib/          sesión, formatos, etiquetas, CSV, coordenadas, SEO
  modules/admin/<m>/  overview, customers, billing, tasks
  modules/      auth, settings
  pages/        Landing
apps/api/src/
  index.ts      acceso, usuarios y empresas
  http.ts       contexto, validación (Input), errores, fechas y dinero
  resources/    plans, customers, billing (facturas y pagos), tasks, index (resumen y empresa)
packages/database/migrations/
scripts/dev.mjs desarrollo local
```

## 4. Secciones
| Sección | Ruta | Documento |
|---|---|---|
| Resumen | `/admin` | `docs/modules/overview.md` |
| Clientes | `/admin/clientes`, `/admin/clientes/:customerId` | `docs/modules/customers.md` |
| Cobranza | `/admin/cobranza` | `docs/modules/billing.md` |
| Tareas | `/admin/tareas` | `docs/modules/tasks.md` |
| Configuración | `/admin/configuracion` | `docs/modules/settings.md`, `auth.md`, `companies.md` |

## 5. Agregar una funcionalidad
1. Contrato en `packages/shared-types`. Si cambia la base, migración nueva y `schema.ts`.
2. Ruta en `apps/api/src/resources/`: empresa de `context.get('identity').tenantId`, validación con `Input`, rol mínimo si no basta con Operador.
3. Prueba en `apps/api/test/resources.test.ts`, siempre con dos empresas.
4. Función en `apps/web/src/api/resources.ts` y pantalla en su módulo.
5. Actualiza el documento del módulo, `docs/architecture/routing.md` y `CHANGELOG.md`.
6. Verifica: `npm test`, `npm run build` y el recorrido con `npm run dev` en escritorio y celular.

## 6. Reglas
- **Empresas:** sale de la sesión, nunca del navegador. Claves primarias y foráneas con `tenant_id`.
- **Permisos:** los aplica la API. En el panel, todo control que guarde datos lleva `data-write` para ocultarse al rol Lectura.
- **Dinero** en centavos en la base y en dólares en la API. **Fechas** `AAAA-MM-DD`, con `today()` en hora de Ecuador.
- Las reglas de negocio van en la API y, si se puede, en la base (índices únicos, `CHECK`).
- No simules integraciones ni inventes datos de red. Sin credenciales en el frontend.
- Formularios cortos en `FormDialog`; no abras una ventana desde otra.
- Colores solo con variables CSS; iconos de `components/Icon.tsx`; textos y tonos de estado en `lib/labels.ts`. Ver `docs/conventions/`.
- Publicar es hacer `push` a `main`: migra la base de producción. Solo con autorización expresa.

## 7. Lo que no existe
Conexión con MikroTik u OLT («cortado» es solo un estado), monitoreo, envío de mensajes, archivos, gastos o caja, comprobantes del SRI, pasarela de pago, cortes o facturación automáticos, recuperación de contraseña por correo, doble factor, registro general de actividad y pruebas de componentes. No los presentes como disponibles.

## 8. Limitaciones
- `sitemap.xml`, `robots.txt` y `og:url` usan el dominio provisional `isp-cloud.example.com`.
- Las listas cargan completas; con miles de clientes hará falta paginar en la API.
- `tenant_app_data` es un archivo de la versión anterior: nada la lee ni la escribe. Ver `docs/architecture/data-model.md`.

## Mantenimiento de la documentación
Al agregar, eliminar o modificar un módulo, actualiza su documento y `CHANGELOG.md`. No documentes lo que no existe.

# Empresas (varios proveedores en la misma plataforma)

Solo en la versión de Cloudflare. Pantalla: `/admin/configuracion?seccion=empresas` (`modules/settings/CompaniesSection.tsx`). API: `/api/platform/companies`.

## Cómo se separan los datos
- Cada empresa es un `tenant`. Sus registros (clientes, cobros, tareas…) están en su propia fila de `tenant_app_data`.
- Un usuario pertenece a una sola empresa; lo garantiza el índice único `memberships_user_unique`. Su correo no se puede repetir en otra.
- La API obtiene la empresa de la sesión, nunca de un dato que mande el navegador. Toda consulta filtra por esa empresa.
- El panel envía `X-Tenant-Id` con la empresa con la que entró la pestaña. No da acceso a nada: si no coincide con la sesión, la API responde 401. Evita que una pestaña vieja lea o guarde datos en otra empresa tras cambiar de cuenta en el mismo navegador. Es obligatorio al guardar.
- Al salir se borran de la memoria los datos de la empresa.

Una ruta nueva debe filtrar por `context.get('identity').tenantId` y tener una prueba con dos empresas en `apps/api/test/users.test.ts`.

## Administrador de la plataforma
Columna `users.platform_admin`. La recibe la primera cuenta creada con el código de configuración (la migración `0004_companies` se la da al dueño si solo hay una empresa). Es aparte del rol Administrador, que solo vale dentro de una empresa.

- Crea empresas con su primer administrador, cambia el nombre y suspende o reactiva el acceso.
- Ve nombre, correo del dueño, cantidad de usuarios, espacio usado y último ingreso. El panel y la API no le muestran los registros de otras empresas.
- Suspender cierra las sesiones de la empresa y conserva sus datos. No puede suspender la suya.
- Solo esa persona puede editar su cuenta o su contraseña; otro administrador de su empresa no.

## Límites
- Las empresas no se registran solas ni se eliminan desde el panel.
- Si el único administrador de una empresa pierde su contraseña, no hay recuperación desde el panel.
- Las fotografías y documentos siguen guardados en el navegador de quien los sube, no en el servidor.
- No hay cobro ni planes por empresa, ni registro de actividad.

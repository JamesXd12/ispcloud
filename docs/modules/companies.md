# Empresas (varios proveedores en la misma plataforma)

Pantalla: Configuración → Plataforma, `/admin/configuracion?seccion=empresas` (`modules/settings/CompaniesSection.tsx`). API: `/api/platform/companies`.

## Cómo se separan los datos
- Cada empresa es un `tenant`. Cada fila de `plans`, `customers`, `invoices`, `payments` y `tasks` lleva su `tenant_id`, que forma parte de la clave primaria.
- Las claves foráneas también incluyen la empresa: la base rechaza, por ejemplo, un cliente con el plan de otra empresa.
- Un usuario pertenece a una sola empresa; lo garantiza el índice único `memberships_user_unique`. Su correo no se puede repetir en otra.
- La API obtiene la empresa de la sesión, nunca de un dato que mande el navegador. Toda consulta filtra por esa empresa.
- El panel envía `X-Tenant-Id` con la empresa con la que entró la pestaña. No da acceso a nada: si no coincide con la sesión, la API responde 401. Evita que una pestaña vieja lea o guarde datos en otra empresa tras cambiar de cuenta en el mismo navegador. Es obligatorio al guardar.

Una ruta nueva debe filtrar por `context.get('identity').tenantId` y tener una prueba con dos empresas en `apps/api/test/resources.test.ts`.

## Administrador de la plataforma
Columna `users.platform_admin`. La recibe la primera cuenta creada con el código de configuración (la migración `0004_companies` se la da al dueño si solo hay una empresa). Es aparte del rol Administrador, que solo vale dentro de una empresa.

- Crea empresas con su primer administrador, cambia el nombre y suspende o reactiva el acceso.
- Ve nombre, correo del administrador principal, cantidad de usuarios y último ingreso. El panel y la API no le muestran los registros de otras empresas.
- Suspender cierra las sesiones de la empresa y conserva sus datos. No puede suspender la suya.
- Solo esa persona puede editar su cuenta o su contraseña; otro administrador de su empresa no.

## Recuperar el acceso
**Plataforma → Recuperar acceso** asigna una contraseña temporal al administrador principal de la empresa: el dueño o, si ya no está activo, su administrador más antiguo.
- Cierra sus sesiones y quita el bloqueo por intentos.
- La contraseña temporal (también la inicial de una empresa nueva) solo permite cambiarla: `users.must_change_password` bloquea el resto de la API hasta entonces. La nueva debe ser distinta.
- Queda en `company_events`, junto con el alta, la suspensión y la reactivación. Los administradores de la empresa lo ven en Configuración → Usuarios; no se puede borrar desde el panel.
- Quien conoce la contraseña temporal podría entrar antes que su dueño: por eso se registra y se avisa en pantalla. Hay que confirmar la identidad de quien la pide.

## Límites
- Las empresas no se registran solas ni se eliminan desde el panel.
- No hay recuperación por correo. Si el administrador de la plataforma pierde su propia contraseña, no se puede recuperar desde el panel.
- No hay cobro ni planes por empresa, ni registro de lo que hace cada usuario dentro de su empresa.

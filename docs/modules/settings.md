# Configuración
Ruta `/admin/configuracion`, sección en `?seccion=`.

| Sección | Quién la ve | Contenido |
|---|---|---|
| Planes | Administrador | Nombre, Mbps de bajada y subida, precio. Cambiar el precio no altera facturas ya generadas. Solo se elimina un plan sin clientes |
| Usuarios | Administrador | Alta, rol, desactivación y contraseñas. Ver `auth.md` |
| Empresa | Administrador | Nombre, teléfono, RUC y dirección |
| Mi cuenta | Todos | Cambio de contraseña |
| Plataforma | Administrador de la plataforma | Empresas. Ver `companies.md` |

API: `/api/plans` y `/api/company`. Todos los roles leen los planes, porque los usan al crear clientes; solo el administrador los cambia.

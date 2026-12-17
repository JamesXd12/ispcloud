# Autenticación y roles
Código: `apps/api/src/index.ts` (rutas `/api/auth/*` y `/api/users`), `modules/auth/` y `lib/auth.tsx` en el panel.

## Roles
| Rol | Puede |
|---|---|
| Lectura | Ver todo. No cambia nada |
| Operador | Además, registrar y editar clientes, facturas, pagos y tareas |
| Administrador | Además, anular pagos y gestionar planes, usuarios y datos de la empresa |

La API aplica el permiso en cada petición y responde 403 si no alcanza. El panel solo oculta los controles (`data-write`, `useAuth().can(rol)`).

## Sesiones
- Cookie `__Host-isp_session` (HttpOnly, Secure, SameSite=Lax), válida 7 días. La base guarda solo su hash.
- Desactivar a un usuario, asignarle contraseña o suspender su empresa cierra sus sesiones.
- Un 401 devuelve a `/login?next=<página>`; solo se aceptan destinos que empiezan por `/admin`.
- Las peticiones que guardan datos se rechazan si `Origin` no es el propio sitio.

## Contraseñas
- PBKDF2 con 100 000 iteraciones (el máximo de Workers) y sal por usuario. Mínimo 12 caracteres.
- Cinco fallos seguidos bloquean la cuenta 15 minutos.
- Una contraseña temporal obliga a crear una propia antes de usar el panel.
- No hay recuperación por correo: la asigna un administrador.

## Primer administrador
La primera instalación usa un código de un solo uso (`setup_tokens`). En local, `npm run dev` crea la cuenta de prueba por ese mismo camino.

## Límites
Sin doble factor ni registro general de actividad. Los pagos guardan quién los registró.

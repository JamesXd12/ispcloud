# Usuarios, sesiones y roles

## Modo local

En desarrollo, el acceso no pide usuario ni contraseña y no crea sesiones. El usuario “Administrador local” solo permite reutilizar la interfaz de permisos del panel. Usuarios, cambios de contraseña y registro central de actividad requieren habilitar el backend.

**Rutas:** `/login` (pública, `noindex`) y `/admin/configuracion?seccion=cuenta|usuarios|actividad`.
**Backend:** `backend/app/modules/auth/` (usuarios, sesiones, roles), `backend/app/modules/audit/` (registro de actividad), `backend/app/cli.py` (consola).

## Qué resuelve
Todo el panel `/admin` y toda la API (salvo `/api/health`, `/api/auth/setup`, `/api/auth/login` y el webhook de WhatsApp) exigen una sesión. Cada persona entra con su correo y su contraseña, y lo que puede hacer depende de su rol. Las acciones importantes quedan registradas con quién, cuándo y desde qué IP.

## Primer administrador
No hay registro público ni contraseña por defecto. En Cloudflare, `/login` permite crear la primera empresa con un código privado de un solo uso:
1. Completa el nombre, empresa, correo y contraseña (mínimo 12 caracteres).
2. El código se consume junto con la creación de la cuenta, dentro de una operación atómica de D1.
3. Si hay un error al guardar, el código sigue disponible para reintentar. Si la cuenta se creó pero el inicio de sesión falla, la pantalla pasa al formulario normal de acceso.

El código puede precargarse con el parámetro `?setup=<código>` en el enlace privado. Mantén ese enlace privado y no lo publiques.

En el backend heredado opcional, con la base vacía, se puede correr el comando desde `backend/`:
```powershell
.venv\Scripts\python -m app.cli create-admin --name "Ana Pérez" --email ana@tuisp.com
```
El comando pide la contraseña sin mostrarla. Si alguien pierde el acceso y no queda otro administrador, `app.cli set-password --email …` asigna una nueva desde la consola y cierra sus sesiones.

## Roles
| Rol | Puede |
|---|---|
| Lectura | Ver todo el monitoreo, eventos, dispositivos y notificaciones. No cambia nada |
| Operador | Lo anterior, y además dar de alta, editar y eliminar dispositivos, y reintentar avisos fallidos |
| Administrador | Todo: credenciales de WhatsApp, prueba de conexión y mensaje de prueba, destinatarios, plantillas, usuarios y registro de actividad |

El backend aplica los permisos en cada petición (403 si el rol no alcanza). El frontend solo oculta los botones que el rol no puede usar (`useAuth().can(rol)` en `src/lib/auth.tsx`).

**Excepción:** los módulos de Administración ISP (clientes, conexiones, cortes, tareas, cobros, finanzas, planes) siguen siendo una demo con datos en el navegador (`localStorage`). Necesitan sesión para verse, pero no distinguen roles porque no pasan por el backend.

## Sesiones
- El backend crea un token aleatorio y lo entrega en la cookie `isp_session` (HttpOnly, SameSite=Lax; Secure con `ISP_COOKIE_SECURE=true`). JavaScript nunca lo ve. La base guarda solo su hash SHA-256.
- La sesión se renueva con el uso. Se cierra tras `ISP_SESSION_IDLE_HOURS` (12) sin actividad, y nunca dura más de `ISP_SESSION_MAX_DAYS` (7).
- Se cierran todas las sesiones de una persona cuando un administrador la desactiva o le asigna contraseña. Cuando la persona cambia su propia contraseña, se cierran las demás y se conserva la actual.
- Si una petición recibe 401, el frontend vuelve a `/login?next=<página>` y, tras entrar, regresa a esa página. Solo acepta destinos que empiezan por `/admin`.
- Si el servidor no responde, el panel muestra "Servidor no disponible" con Reintentar en vez de mandar al inicio de sesión.

## Contraseñas e intentos
- scrypt (biblioteca estándar de Python), con sal por usuario y parámetros guardados en el propio hash.
- Mínimo 10 caracteres, máximo 128, y no pueden ser un solo carácter repetido.
- El error de inicio de sesión es el mismo para un correo inexistente, una contraseña incorrecta o un usuario desactivado. El tiempo de respuesta también es parecido.
- Tras `ISP_LOGIN_MAX_ATTEMPTS` (5) fallos seguidos, la cuenta se bloquea `ISP_LOGIN_LOCK_MINUTES` (15) minutos (429).
- No hay recuperación por correo: un administrador asigna una contraseña nueva desde Configuración → Usuarios, o se usa la consola.

## Protección contra CSRF
Además de SameSite=Lax, el backend rechaza (403) las peticiones que modifican datos cuando el encabezado `Origin` no es el propio servidor, uno de `ISP_CORS_ORIGINS` ni `ISP_PUBLIC_BASE_URL`.

## Usuarios (Configuración → Usuarios, solo admin)
- Alta con nombre, correo, rol y contraseña inicial. El correo se guarda en minúsculas y es único (409 si se repite).
- Edición de nombre, correo, rol y estado. Los usuarios no se borran, se desactivan: así el registro conserva quién hizo cada cosa.
- Nadie puede quitarse el rol de administrador ni desactivarse a sí mismo, y siempre debe quedar al menos un administrador activo.

## Registro de actividad (Configuración → Actividad, solo admin)
Registra, con usuario, IP, fecha y un resumen legible:
- inicios y cierres de sesión, e intentos rechazados;
- cambios de contraseña;
- altas y cambios de usuarios;
- altas, ediciones y bajas de dispositivos;
- cambios en WhatsApp y pruebas de conexión;
- destinatarios, plantillas y reintentos de avisos.

De las credenciales solo anota qué secreto cambió, nunca su valor. Se filtra por tipo y se carga por páginas. El panel no permite editarlo ni borrarlo.

## Límites actuales
- Un solo tenant (`ISP_DEFAULT_TENANT_ID`). El modelo ya guarda `tenant_id` en usuarios y datos.
- Sin doble factor, sin recuperación por correo y sin inicio de sesión con proveedores externos.
- El registro de actividad no tiene política de retención: crece sin límite.
- Los módulos administrativos de demo no tienen permisos por rol (ver arriba).

## Pruebas
- `backend/tests/test_auth.py` cubre:
  - acceso sin sesión;
  - inicio y cierre de sesión;
  - cookie y token guardado como hash;
  - bloqueo por intentos;
  - usuario desactivado;
  - vencimiento y renovación de la sesión;
  - origen ajeno;
  - permisos por rol;
  - gestión de usuarios y sus límites;
  - cambio y asignación de contraseña;
  - registro de actividad sin secretos;
  - comandos de consola.
- `src/lib/auth.test.ts` cubre la validación del destino tras iniciar sesión.


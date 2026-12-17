# Backend de ISP Cloud (archivado)

> Archivado desde la Beta 0.1: el panel usa el Worker de `apps/api` y ya no se conecta a este backend. Se conserva por el motor de monitoreo y los avisos de WhatsApp, que podrían retomarse. Las rutas `docs/modules/` que se citan aquí están en `backend/docs/`.

API REST en Python (FastAPI + SQLAlchemy + Alembic). Guarda el inventario de dispositivos en una base de datos real: SQLite en desarrollo y PostgreSQL en producción.

## Puesta en marcha (Windows, PowerShell, desde `backend/`)
```powershell
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements-dev.txt
.venv\Scripts\python -m alembic upgrade head
.venv\Scripts\python -m app.cli create-admin --name "Tu nombre" --email tu@correo.com   # primer administrador
.venv\Scripts\python -m uvicorn app.main:app --port 8000 --reload
```
- Documentación interactiva: http://127.0.0.1:8000/docs
- Salud: `GET /api/health` (pública). Todo lo demás exige sesión, salvo `/api/auth/setup`, `/api/auth/login` y el webhook de WhatsApp.
- El frontend funciona en modo local por defecto. Para probar este backend, crea `.env.local` en la raíz con `VITE_USE_BACKEND=true`; entonces Vite reenvía `/api` a `127.0.0.1:8000` (`vite.config.ts`).

## Configuración
Variables con prefijo `ISP_` o archivo `backend/.env` (ver `.env.example`):
| Variable | Por defecto | Uso |
|---|---|---|
| `ISP_DATABASE_URL` | `sqlite:///backend/isp_cloud.db` | Para PostgreSQL: `postgresql+psycopg://usuario:clave@host/isp_cloud` (instalar `psycopg[binary]`) |
| `ISP_CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Orígenes del frontend permitidos |
| `ISP_DEFAULT_TENANT_ID` | `default` | Tenant de los usuarios que crea la consola y de los procesos de monitoreo y notificación |
| `ISP_COOKIE_SECURE` | `false` | Cookie de sesión solo por HTTPS. **Ponlo en `true` en producción** (detrás de HTTPS) |
| `ISP_SESSION_IDLE_HOURS` | `12` | La sesión se cierra tras estas horas sin uso |
| `ISP_SESSION_MAX_DAYS` | `7` | Límite absoluto de una sesión, aunque se use |
| `ISP_LOGIN_MAX_ATTEMPTS` / `ISP_LOGIN_LOCK_MINUTES` | `5` / `15` | Intentos fallidos seguidos antes de bloquear la cuenta, y por cuánto tiempo |
| `ISP_SECRET_KEY` | (archivo `backend/.secret_key`) | Clave Fernet para cifrar credenciales. **Obligatoria en producción**; genera una con `python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"` y guárdala aparte: sin ella no se pueden leer las credenciales guardadas |
| `ISP_PUBLIC_BASE_URL` | — | Dirección HTTPS pública del backend, para mostrar la URL del webhook de WhatsApp |
| `ISP_TIMEZONE` | `America/Guayaquil` | Zona horaria de las fechas en los mensajes |

## Estructura
```
app/
  main.py               app FastAPI, CORS, manejo de errores, /api/health
  core/config.py        configuración
  core/db.py            motor, sesión por petición, Base
  core/tenancy.py       tenant de la petición: el del usuario con sesión
  cli.py                comandos de consola: create-admin, set-password
  core/timeutil.py      fechas UTC; core/schemas.py: CamelModel y UtcDateTime
  modules/devices/      models, schemas (validación), service (reglas), router (HTTP)
  core/crypto.py        cifrado de credenciales (Fernet, ISP_SECRET_KEY); core/errors.py: AppError
  modules/events/       eventos (historial y cola del notificador)
  modules/monitoring/   models, prober (ping), engine (máquina de estados), queries y router (lectura)
  modules/notifications/ WhatsApp Cloud API: config, destinatarios, plantillas, envío (dispatch), webhook
  modules/auth/         usuarios, contraseñas (scrypt), sesiones, roles (deps.require_role)
  modules/audit/        registro de actividad
  workers/monitor.py    proceso de monitoreo
  workers/notifier.py   proceso de envío de avisos
deploy/                 ejemplos de servicio systemd (monitor y notificador)
migrations/             Alembic (render_as_batch para SQLite)
tests/                  pytest; cada prueba crea la base con las migraciones reales
```
Cada módulo sigue el mismo patrón `models / schemas / service / router`.

## Usuarios, sesiones y roles
Detalle en `docs/modules/auth.md`. Resumen:
- **Sesión** en cookie `isp_session` (HttpOnly, SameSite=Lax, Secure según `ISP_COOKIE_SECURE`). La base guarda solo el hash SHA-256 del token. Se renueva con el uso y vence por inactividad o por edad máxima.
- **Contraseñas** con scrypt (biblioteca estándar), mínimo 10 caracteres. Tras `ISP_LOGIN_MAX_ATTEMPTS` fallos seguidos la cuenta se bloquea temporalmente (429). El mensaje de error no revela si el correo existe.
- **Roles**: `lectura` (solo ve) < `operador` (gestiona dispositivos, reintenta avisos) < `admin` (WhatsApp, destinatarios, plantillas, usuarios, actividad). Sin rol suficiente: 403.
- **Origen**: las peticiones que modifican (POST/PUT/PATCH/DELETE) con un `Origin` ajeno a `ISP_CORS_ORIGINS` y al propio servidor se rechazan (403), como defensa contra CSRF. El webhook de Meta queda exento.
- **Primer administrador y recuperación** solo desde la consola del servidor:
```powershell
.venv\Scripts\python -m app.cli create-admin --name "Ana Pérez" --email ana@tuisp.com
.venv\Scripts\python -m app.cli set-password --email ana@tuisp.com      # olvidó la contraseña; cierra sus sesiones
```
Piden la contraseña sin mostrarla. `--password-stdin` la lee de la entrada estándar (para scripts).

## API de usuarios y actividad
| Método | Ruta | Rol | Descripción |
|---|---|---|---|
| GET | `/api/auth/setup` | público | `setupRequired`: aún no hay usuarios |
| POST | `/api/auth/login` | público | Inicia sesión y pone la cookie (401 genérico, 429 si está bloqueada) |
| POST | `/api/auth/logout` | sesión | Cierra la sesión actual (204) |
| GET | `/api/auth/me` | sesión | Usuario actual |
| POST | `/api/auth/password` | sesión | Cambia la propia contraseña (pide la actual); cierra las demás sesiones |
| GET / POST | `/api/users` | admin | Listado / alta (409 si el correo existe) |
| PUT | `/api/users/{id}` | admin | Nombre, correo, rol, activo. No puedes quitarte el rol ni desactivarte, y siempre queda un admin activo. Desactivar cierra sus sesiones |
| POST | `/api/users/{id}/password` | admin | Asigna una contraseña nueva y cierra sus sesiones |
| GET | `/api/audit?limit=&beforeId=&userId=&action=` | admin | Registro de actividad; `action` filtra por prefijo (`device.`) |

Cada inicio de sesión (y cada intento fallido), cambio de usuarios, dispositivos, WhatsApp, destinatarios, plantillas y reintentos queda en el registro con usuario, IP y fecha. De las credenciales de WhatsApp solo se anota *qué* secreto cambió, nunca su valor.

## API de dispositivos
Leer: cualquier rol. Alta, edición y baja: operador o admin.

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/devices?kind=&q=` | Listado (filtro por tipo y búsqueda por nombre, IP, MAC, serie, marca, modelo, ubicación) |
| POST | `/api/devices` | Alta (201) |
| GET | `/api/devices/{id}` | Ficha |
| PUT | `/api/devices/{id}` | Edición completa |
| DELETE | `/api/devices/{id}` | Baja (204); los equipos que dependían de él quedan sin dependencia |

JSON en camelCase. Reglas: IP válida (IPv4/IPv6) y única por tenant (409 si se repite); MAC normalizada a `AA:BB:CC:DD:EE:FF`; latitud y longitud juntas; el equipo padre debe existir y no formar ciclos. Los errores de validación responden 422 con `detail` y `fields` (error por campo).

## Motor de monitoreo (proceso aparte)
El monitoreo no corre dentro de la API: es un proceso independiente que comparte la base de datos.
```powershell
.venv\Scripts\python -m app.workers.monitor          # continuo
.venv\Scripts\python -m app.workers.monitor --once   # un solo ciclo (diagnóstico)
```
Debe ejecutarse en una máquina que alcance por red a los equipos. Usa el comando `ping` del sistema (Windows o Linux), sin permisos de administrador. Cada hora borra mediciones más antiguas que `ISP_PROBE_RETENTION_DAYS`; los incidentes y eventos se conservan.

| Variable | Por defecto | Uso |
|---|---|---|
| `ISP_MONITOR_INTERVAL_SECONDS` | `30` | Cada cuánto se chequean todos los equipos |
| `ISP_PING_COUNT` | `4` | Paquetes por chequeo |
| `ISP_PING_TIMEOUT_MS` | `1000` | Espera por paquete |
| `ISP_MAX_PARALLEL_PINGS` | `50` | Pings simultáneos |
| `ISP_FAILURES_TO_DOWN` | `3` | Chequeos sin respuesta para declarar caída |
| `ISP_SUCCESSES_TO_UP` | `2` | Chequeos con respuesta para declarar recuperación |
| `ISP_LATENCY_WARN_MS` | `150` | Umbral de latencia elevada |
| `ISP_LOSS_WARN_PCT` | `20` | Umbral de pérdida de paquetes |
| `ISP_DEGRADED_CHECKS` | `2` | Chequeos seguidos sobre el umbral para marcar degradado |
| `ISP_PROBE_RETENTION_DAYS` | `30` | Días de mediciones guardadas |

Como servicio: en Linux, `deploy/isp-cloud-monitor.service` (systemd). En Windows, regístralo con NSSM (`nssm install ISPCloudMonitor <ruta>\.venv\Scripts\python.exe -m app.workers.monitor`, directorio `backend`) o con el Programador de tareas ("Al iniciar el sistema", sin límite de tiempo).

## API de monitoreo y eventos
| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/monitoring/status` | Si el motor está en marcha (último ciclo hace menos de 3 intervalos, mínimo 90 s), intervalo, equipos chequeados, último error |
| GET | `/api/monitoring/overview` | Conteos por estado, disponibilidad 24 h, latencia y pérdida medias, alertas activas y eventos recientes |
| GET | `/api/monitoring/states` | Estado actual de cada equipo monitoreado |
| GET | `/api/monitoring/devices/{id}?hours=24` | Estado, métricas, disponibilidad 24 h / 7 d, serie de latencia (máx. 240 puntos) e incidentes |
| GET | `/api/events?limit=&beforeId=&deviceId=&type=` | Historial de eventos, del más reciente; `type` se puede repetir |

Fechas siempre en UTC ISO 8601 con `Z`.

## Notificador de WhatsApp (proceso aparte)
Lee los eventos nuevos, los convierte en mensajes según plantillas y destinatarios, y los envía por WhatsApp Cloud API con reintentos. Detalle funcional y pasos en Meta: `docs/modules/notifications.md`.
```powershell
.venv\Scripts\python -m app.workers.notifier          # continuo
.venv\Scripts\python -m app.workers.notifier --once   # un ciclo (diagnóstico)
```
Necesita salida a internet hacia `graph.facebook.com`. Como servicio: `deploy/isp-cloud-notifier.service` (o NSSM / Programador de tareas en Windows, igual que el monitor).

| Variable | Por defecto | Uso |
|---|---|---|
| `ISP_NOTIFIER_INTERVAL_SECONDS` | `5` | Cada cuánto revisa eventos y envíos pendientes |
| `ISP_NOTIFY_MAX_EVENT_AGE_MINUTES` | `30` | Eventos más antiguos se omiten en vez de avisarse tarde |
| `ISP_WHATSAPP_API_VERSION` | `v23.0` | Versión de la Graph API |

## API de notificaciones
Leer: cualquier rol. Reintentar un mensaje: operador o admin. Todo lo demás que modifica (credenciales, prueba de conexión, mensaje de prueba, destinatarios, plantillas): admin.

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/notifications/status` | Notificador en marcha, enviados / fallidos / omitidos 24 h, en cola |
| GET / PUT | `/api/notifications/whatsapp` | Configuración; los secretos se devuelven solo enmascarados (`••••1234`) y un secreto vacío al guardar conserva el anterior |
| DELETE | `/api/notifications/whatsapp/credentials` | Borra credenciales y desactiva el envío |
| POST | `/api/notifications/whatsapp/check` | Prueba la conexión consultando el número a Meta |
| POST | `/api/notifications/whatsapp/test-message` | Envía una plantilla de prueba (queda en el historial) |
| GET | `/api/notifications/whatsapp/templates` | Plantillas de la cuenta (requiere WABA ID) |
| GET | `/api/notifications/variables` | Variables disponibles para las plantillas |
| GET / POST | `/api/notifications/recipients` | Destinatarios (teléfono único por tenant, 409 si se repite) |
| PUT / DELETE | `/api/notifications/recipients/{id}` | Editar / eliminar |
| GET | `/api/notifications/rules` | Plantilla asignada a cada tipo de evento |
| PUT / DELETE | `/api/notifications/rules/{event_type}` | Asignar / quitar plantilla |
| GET | `/api/notifications/messages?limit=&beforeId=&status=` | Historial |
| POST | `/api/notifications/messages/{id}/retry` | Reintentar un mensaje fallido |
| GET / POST | `/api/notifications/whatsapp/webhook` | Webhook de Meta: verificación (`hub.verify_token`) y estados de entrega con firma `X-Hub-Signature-256` |

Los errores de Meta responden 409 con el mensaje traducido (nunca con el token).

## Pruebas
```powershell
.venv\Scripts\python -m pytest -q
.venv\Scripts\python -m pytest -q --cov=app --cov-report=term-missing   # cobertura
```

## Cambios en el modelo
Edita el modelo y genera una migración: `.venv\Scripts\python -m alembic revision --autogenerate -m "descripcion"`; revisa el archivo generado y aplica con `alembic upgrade head`. `alembic check` confirma que modelo y migraciones coinciden.

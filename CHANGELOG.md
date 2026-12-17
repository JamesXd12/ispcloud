# Changelog

## Beta 0.1
Panel reducido a lo que necesita un ISP que empieza.
- **Cinco secciones:** Resumen, Clientes, Cobranza, Tareas y Configuración. En el celular, barra inferior y listas en tarjetas.
- **Datos en tablas:** `plans`, `customers`, `invoices`, `payments` y `tasks` en lugar de un JSON por empresa. Sin límite de 800 KB ni conflictos al guardar a la vez. La migración D1 `0006_core_isp` copia los datos existentes y conserva el JSON como archivo.
- **API por recurso:** `/api/dashboard`, `/api/customers`, `/api/invoices`, `/api/payments`, `/api/tasks`, `/api/plans` y `/api/company`. Se retira `/api/app-data`.
- **Permisos en el servidor:** Lectura no puede guardar nada; planes, empresa y anulación de pagos son de administradores.
- **Un cliente, un plan:** se asigna en la ficha, sin crear una conexión aparte. La ficha es una sola página.
- **Pagos:** se aplican a la factura más antigua y un reintento no los duplica.
- **Desarrollo:** `npm run dev` usa el mismo Worker que producción con una base local. Se retira el modo con datos de ejemplo en el navegador.
- **Retirado:** monitoreo, dispositivos, eventos, avisos de WhatsApp, conexiones y equipos de red, gastos, cierres de caja, fotos y documentos, historial automático, búsqueda global y descarga del respaldo en JSON. El backend Python queda archivado en `backend/`.

## Recuperación de acceso
- **Empresas → Recuperar acceso:** contraseña temporal para el administrador de una empresa que olvidó la suya. Migración D1 `0005_access_recovery`.
- Con una contraseña temporal, o la inicial de una empresa nueva, el panel obliga a crear una propia antes de continuar.
- Cada empresa ve en Configuración → Usuarios lo que hizo el administrador de la plataforma: alta, suspensión, reactivación y contraseñas temporales.
- Al cambiar la contraseña, la nueva debe ser distinta de la actual.

## Varias empresas
- **Empresas** en Configuración, para el administrador de la plataforma: alta con su primer administrador, cambio de nombre y suspensión. Migración D1 `0004_companies`.
- **Corregido (importante):** si en un navegador se entraba con otra empresa, una pestaña que seguía abierta podía guardar los datos de la primera en la segunda. Ahora la API lo rechaza y pide volver a entrar.
- El panel muestra el nombre de la empresa y, al salir, borra sus datos de la memoria.
- La base de datos garantiza que un usuario pertenezca a una sola empresa.

## Facturación, importación y trabajo en equipo
- **Corregido (importante):** en producción, Conexiones mostraba «Restablecer datos de ejemplo», que habría reemplazado los datos reales de la empresa. Ahora solo existe en modo local.
- **Facturación:** generar las facturas del mes sin duplicar, facturas sueltas con concepto, anulación de las que no tienen pagos y paso automático a vencida. Antes no había forma de crear facturas, así que cobros y cortes no se podían usar con datos reales.
- **Saldos:** los pagos proponen el saldo, no aceptan más de lo que se debe y los totales descuentan los abonos.
- **Clientes:** importar y exportar en CSV, con revisión por fila antes de guardar.
- **Equipos de red:** registro de routers y OLT para asignarlos a las conexiones.
- **Primeros pasos:** guía en el resumen operativo para empresas nuevas.
- **Rol Lectura:** ya no ve los controles de edición en los módulos administrativos.
- **Varias personas:** los cambios de otros aparecen al volver a la pestaña o cada minuto. Pagos, cortes, tareas de corte y gastos quedan con el nombre de quien los registró.
- **Datos y respaldo:** descarga de todos los registros y espacio usado, para administradores.

## Usuarios en la versión de Cloudflare
- Configuración → Usuarios disponible en producción para administradores: alta con rol y contraseña inicial, edición, desactivación y asignación de contraseña. Migración D1 `0003_team_users`.
- Varias personas pueden trabajar a la vez: los datos de la empresa llevan versión y los cambios simultáneos se combinan registro por registro, en lugar de que el último en guardar borre lo de los demás.
- Las notas y el historial del cliente se firman con el nombre de quien inició sesión.
- Corregido: escribir mal la contraseña actual al cambiarla cerraba la sesión del panel.

## Cifrado de contraseñas compatible con Workers
- Corregido: PBKDF2 usaba 120 000 iteraciones y Workers admite 100 000 como máximo, lo que impedía crear el primer administrador. Ahora usa 100 000, con una prueba que vigila el límite.

## Flujo de alta cloud más recuperable
- El código de configuración se reclama junto con la creación de la empresa y la cuenta en una operación atómica de D1; un error al guardar permite reintentar sin pedir otro código.
- Se evita el doble envío del formulario, se conserva el resto de los datos cuando falla el alta y se muestra el formulario normal si la cuenta se creó pero el inicio de sesión automático falla.
- El campo de código elimina espacios accidentales y acepta un enlace privado con `?setup=<código>` para precargarlo.

## Acceso cloud inicial
- Autenticación para la primera empresa con código de configuración de un solo uso, contraseña con PBKDF2, sesiones `HttpOnly` y protección contra intentos repetidos.
- Datos del panel guardados en D1 dentro del tenant asociado a la sesión; la API no acepta un `tenant_id` del navegador.
- Habilitado el alta de planes y clientes sin datos de demo en producción.
- El Worker mantiene privados los módulos que todavía no están conectados (agente de monitoreo, gestión de usuarios y archivos en R2).

## Configuración inicial de Cloudflare
- Enlazado el Worker existente `ispcloud` con una base D1 gratuita del mismo nombre.
- Corregida la configuración de Wrangler para usar el Worker real y quitar IDs marcadores de D1/R2 y un entorno `production` incompleto.
- Preparada Workers Builds para instalar dependencias desde el monorepo y apuntar explícitamente al Worker en `apps/api`.
- R2 y el acceso público quedan pendientes: R2 requiere activar la suscripción y la API todavía no implementa autenticación ni CRUD administrativo.

## Modo local sin backend
- `npm run dev` abre el panel sin exigir login, FastAPI ni base de datos; el modo backend se activa con `VITE_USE_BACKEND=true` en `.env.local`.
- Inventario de dispositivos funcional con persistencia en el navegador; los datos de monitoreo quedan vacíos y se identifican como no disponibles en modo local.
- WhatsApp y gestión de usuarios no muestran formularios que impliquen guardar secretos o cuentas inexistentes en local.
- README y documentación de dispositivos, monitoreo y notificaciones actualizados con el arranque simple y los requisitos opcionales del backend.

## Autenticación, roles y actividad
- **Inicio de sesión** en `/login`, con correo y contraseña. La sesión vive en el servidor y viaja en una cookie HttpOnly: el token nunca llega a JavaScript y la base guarda solo su hash. Vence tras 12 h sin uso o a los 7 días, y se renueva mientras se usa.
- **Todo el panel y la API exigen sesión**, salvo la salud, el inicio de sesión y el webhook de Meta. Si la sesión vence, el panel vuelve al inicio de sesión y luego regresa a la página en que estabas. Si el servidor no responde, muestra Reintentar.
- **Roles** aplicados por el backend (403):
  - Lectura solo ve.
  - Operador gestiona dispositivos y reintenta avisos.
  - Administrador además configura WhatsApp, destinatarios, plantillas y usuarios.
  
  La interfaz oculta lo que el rol no permite.
- **Configuración** (`/admin/configuracion`):
  - Mi cuenta, con cambio de contraseña.
  - Usuarios: alta, edición, desactivación y asignar contraseña. Nadie puede quitarse su rol de administrador ni desactivarse, y siempre queda un administrador.
  - Actividad: quién hizo qué, cuándo y desde qué IP, con filtros. De los secretos solo se anota que cambiaron.
- **Seguridad:**
  - Contraseñas con scrypt, de 10 caracteres como mínimo.
  - Bloqueo de 15 min tras 5 intentos fallidos.
  - El mensaje de error no revela si el correo existe.
  - Se rechazan las escrituras desde otro origen (CSRF).
  - Cambiar la contraseña, o que un administrador la asigne o desactive al usuario, cierra sus otras sesiones.
- **Consola:** `python -m app.cli create-admin` crea el primer administrador y `set-password` recupera el acceso. No hay contraseñas por defecto.
- Nuevas variables: `ISP_COOKIE_SECURE`, `ISP_SESSION_IDLE_HOURS`, `ISP_SESSION_MAX_DAYS`, `ISP_LOGIN_MAX_ATTEMPTS` y `ISP_LOGIN_LOCK_MINUTES`. Migración `0004_auth`, que crea las tablas `users`, `user_sessions` y `audit_log`.
- **Pruebas:** 63 en el backend (12 nuevas en `test_auth.py`) y 25 en el frontend.
- **Corregido:** el estilo `.form-hint`, usado en Notificaciones, no estaba definido.
- Nuevo documento: `docs/modules/auth.md`.

## Pruebas y correcciones (fase 7)
- **Backend:** 51 pruebas (antes 37), cobertura ~95 %. Nuevas: historial de eventos (filtros, paginación, eventos que sobreviven a la baja del equipo), procesos `monitor` y `notifier` en modo `--once`, credenciales ilegibles tras cambiar `ISP_SECRET_KEY`, validación de plantillas y destinatarios, historial y reintentos, límite de reintentos, formato de variables y teléfonos. `pytest-cov` en `requirements-dev.txt`.
- **Frontend:** Vitest (`npm test`) con 22 pruebas de la lógica: validación de celular/cédula/RUC/IP, formatos, saldo y regla de corte, libro de movimientos y cliente HTTP.
- Corregido: si cambia `ISP_SECRET_KEY`, el notificador ahora registra una **Falla de integración** en lugar de fallar en silencio.
- Corregido: en pantallas angostas el mensaje de tabla vacía quedaba cortado dentro del área con desplazamiento horizontal.
- Corregido: Vite recargaba el panel cuando cambiaban archivos del backend (`backend/.venv`); ahora los ignora.
- Activadas las opciones de React Router v7 (`v7_startTransition`, `v7_relativeSplatPath`): sin advertencias en la consola.
- La landing y sus metadatos describen el producto actual (monitoreo, avisos por WhatsApp, administración) en vez de solo facturación.
- Nueva guía `docs/conventions/testing.md`.
## Notificaciones por WhatsApp (fase 6)
- Nueva página **Notificaciones** (`/admin/notificaciones`, grupo Monitoreo) con pestañas WhatsApp, Destinatarios, Plantillas e Historial, y resumen de estado (conexión, envío, notificador, enviados/fallidos 24 h).
- Configuración de **WhatsApp Cloud API** (Phone Number ID, WABA ID, App ID, token, App Secret, verify token). Los secretos se guardan **cifrados** en el backend (`ISP_SECRET_KEY`) y solo se muestran enmascarados.
- **Probar conexión** y **mensaje de prueba** reales contra Meta, con los errores de Meta explicados en español.
- Destinatarios con celular normalizado (`099…` → `593…`) y tipos de evento suscritos; plantilla aprobada por tipo de evento con variables (`nombre_equipo`, `ip`, `fecha_hora`, `latencia`…), filtro por tipo de equipo y vista previa del cuerpo.
- Nuevo proceso **notificador** (`python -m app.workers.notifier`): antirrepetición por evento y destinatario, tiempo de espera entre avisos repetidos, omisión de eventos viejos y de equipos en mantenimiento, reintentos a 1/5/15 min, historial con estado y reintento manual.
- Webhook de Meta (`/api/notifications/whatsapp/webhook`) con verificación y firma `X-Hub-Signature-256`: actualiza entregado / leído / fallido.
- Nuevo evento **Falla de integración** cuando Meta rechaza las credenciales; aparece en Eventos → Sistema.
- Tablas nuevas (migración `0003_notifications`), 14 pruebas con pytest y servicio systemd de ejemplo `backend/deploy/isp-cloud-notifier.service`.
- No incluido: evento de disponibilidad reducida, mensajes de texto libre y otros canales.
## Motor de monitoreo (fase 5)
- **Monitoreo ICMP real** como proceso independiente (`python -m app.workers.monitor`): ping a los equipos con monitoreo activado, latencia, pérdida, disponibilidad, caídas (3 fallos seguidos), recuperaciones (2 éxitos), degradación por latencia ≥ 150 ms o pérdida ≥ 20 %, incidentes con duración y latido del proceso. Umbrales configurables con variables `ISP_*`.
- Tablas nuevas (migración `0002_monitoring`): `probe_results`, `device_states`, `incidents`, `events`, `monitor_heartbeat`. Registrar un dispositivo genera el evento "Nuevo dispositivo".
- API: `/api/monitoring/status`, `/overview`, `/states`, `/devices/{id}` y `/api/events`.
- **Estado de la red** muestra datos medidos: resumen, "Necesita atención", eventos recientes y aviso con el comando de arranque si el motor está detenido.
- Ficha del dispositivo con estado, métricas, gráfico de latencia (24 h / 7 días, con franjas sin respuesta, umbral, tooltip y tabla de datos), historial de desconexiones y eventos.
- Nueva página **Eventos** (`/admin/eventos`) con filtros y paginación.
- La tabla de dispositivos muestra el estado medido y la latencia; la barra lateral indica si el motor está en marcha, detenido o sin iniciar.
- Las vistas en vivo se refrescan cada 15 s (no se usa WebSocket: el motor mide cada 30 s).
- Ejemplo de servicio systemd en `backend/deploy/`.
## Backend y dispositivos (fase 4)
- Nuevo backend en `backend/` (Python, FastAPI, SQLAlchemy, Alembic): SQLite en desarrollo, preparado para PostgreSQL, `tenant_id` en la tabla, `/api/health` y documentación interactiva en `/docs`.
- API de dispositivos `/api/devices` (listar con filtros, crear, ver, editar, eliminar). Validación: IP válida y única, MAC normalizada, coordenadas juntas, dependencia sin ciclos. Errores por campo. 9 pruebas con pytest sobre las migraciones reales.
- Nuevo módulo **Dispositivos** (`/admin/dispositivos`): listado con búsqueda y filtro por tipo, ficha individual con mapa y equipos dependientes, formulario de alta/edición con selección en mapa, eliminación con confirmación.
- **Estado de la red** muestra el inventario real (por tipo, listos para monitorear, sin IP, excluidos) y sigue sin mostrar mediciones inventadas.
- Si el backend está apagado, las pantallas lo indican ("El servidor de ISP Cloud no responde") con opción de reintentar; el proxy de Vite responde 503 en ese caso.
- "Red y equipos" pasa a **Conexiones de clientes** (`/admin/conexiones`, grupo Administración ISP) sin las tarjetas de equipos de ejemplo; `/admin/red` redirige allí.
- Nuevo cliente HTTP en `src/api/`, tipos `Device`/`DeviceInput`, etiquetas `deviceKind`/`deviceStatus` e icono `server`.
- Configuración de arranque del backend en `.claude/launch.json` y `.gitignore` para el entorno de Python y la base local.

## Reorientación a monitoreo (fase 3)
- El inicio del panel (`/admin`) es ahora **Estado de la red**: indica que el servicio de monitoreo aún no está conectado, no muestra cifras inventadas y lista los equipos registrados como "Sin monitorear".
- Sidebar reorganizada en dos grupos: **Monitoreo** (Estado de la red, Equipos de red) y **Administración ISP** (Resumen operativo, Clientes, Cortes, Tareas, Facturas y pagos, Finanzas, Planes). "Red y equipos" pasa a llamarse "Equipos de red".
- El antiguo inicio se conserva como **Resumen operativo** en `/admin/operacion`.
- Los módulos administrativos se movieron a `src/modules/admin/` sin cambiar sus rutas.
- Se eliminó `integrations/simulatedGateway.ts`, que inventaba en línea/fuera de línea, potencia RX y uptime. Lo reemplaza `disconnectedGateway.ts`: sin estados en vivo y con suspensiones/reconexiones que solo se registran, avisando que deben aplicarse en el MikroTik/OLT. `ActionResult` incorpora `applied`.
- La ficha de conexión muestra "Estado en vivo no disponible" y la sidebar "Monitoreo: sin conectar".
- Corregido: Finanzas usaba `Link` sin importarlo, lo que impedía compilar.
- Nueva documentación: `docs/architecture/roadmap.md` y `docs/modules/monitoring.md`; `docs/modules/dashboard.md` pasa a `overview.md`.

## Simplificación de navegación y resúmenes
- Inicio conserva los indicadores generales de clientes y deja deuda y cortes para sus flujos de gestión.
- Cortes muestra los conteos en sus pestañas y elimina la franja que repetía esos mismos datos.
- Clientes prioriza filtros frecuentes; situación de instalación/corte y filtros técnicos quedan en “Más filtros”.
- Finanzas se enfoca en ingresos cobrados, gastos y caja; Facturas y pagos mantiene la gestión de facturas y cobros.
- Se aclara que Cortes gestiona suspensiones/reconexiones y Tareas asigna el trabajo del equipo.
- Red y equipos informa el modo simulado sin mostrar una lista de integraciones futuras dentro de la pantalla.

## Expediente digital del cliente
- La ficha del cliente se organiza en pestañas: Resumen, Información adicional, Fotografías, Documentos, Ubicación, Facturas y pagos, Tareas e Historial. La pestaña queda en la URL (`?seccion=`). La pestaña "Conexión y equipos" se integró en Resumen.
- Información adicional: notas por tipo (general, administrativa, técnica, instalación, interna) con fecha, autor, edición y eliminación.
- Fotografías: carga por arrastrar y soltar, galería, visor a pantalla completa, descripciones, descarga y eliminación con confirmación.
- Documentos: carga de PDF, Office, TXT, ZIP, RAR y otros formatos con validación de tipo y tamaño, iconos por formato, descripción, descarga y eliminación.
- Ubicación: dirección, sector, referencia y coordenadas con mapa interactivo (OpenStreetMap), ubicación actual, enlace a Google Maps y clientes cercanos.
- Historial unificado del cliente: cambios del expediente, cortes, pagos y tareas completadas.
- Archivos guardados en IndexedDB (`lib/fileStorage.ts`), preparados para cambiar a un almacenamiento en servidor. Nuevo diálogo de confirmación reutilizable (`ConfirmDialog`) y zona de carga (`DropZone`).
- Editar los datos del cliente ya no borra campos que el formulario no muestra (sector, referencia, coordenadas).

## Finanzas simplificadas
- Tres vistas en lugar de cuatro: Resumen, Movimientos y Caja del día. Ingresos y Egresos se unieron en una sola lista de movimientos.
- Resumen con tres cifras (Entró, Salió, Te quedó) y variación contra el mes anterior; se quitaron facturado/por cobrar/vencido repetidos de Cobros (queda una línea con enlace).
- Nuevo registro de "otros ingresos" (instalaciones, venta de equipos) junto a los gastos, con un solo formulario.
- Totales por forma de pago (entró/salió/neto), exportación CSV de movimientos y acción "repetir hoy" para gastos fijos.
- Cierre de caja con un solo dato (efectivo contado), resultado "sobran/faltan" y fondo inicial heredado; incluye otros ingresos en efectivo.
- Montos negativos se muestran como `−$2.00`.

## Finanzas
- Nuevo apartado `/admin/finanzas` con resumen de ingresos cobrados, egresos, flujo neto, facturación y saldos pendientes.
- Comparativo visual de seis meses y egresos agrupados por categoría.
- Registro, edición, búsqueda y eliminación de egresos; los ingresos se vinculan con pagos y facturas existentes.
- Caja diaria con movimientos por método, arqueo de efectivo y cierre con diferencia calculada e historial.
- Se añadió persistencia local de egresos y cierres, migrando los datos del navegador desde el esquema v2.

## Filtros avanzados de clientes
- Añadidos filtros combinables por IP, router/OLT, modelo de router, tipo de conexión, zona, plan, etiqueta y equipo sin asignar.
- Añadida búsqueda específica por ONU, serial, MAC, PPPoE y puerto; los filtros se conservan en la URL y se pueden limpiar juntos.
- Añadido filtro rápido para facturas vencidas, separado de deuda pendiente y candidatos a corte.
- Al filtrar por conexión, la tabla enseña la conexión que coincide con los criterios.

## 0.2.0 - Rediseño como sistema de gestión ISP
- Nuevo sistema visual: variables de diseño, modo oscuro, sidebar agrupado (Operación / Administración) con contadores, barra superior, iconos SVG propios, animaciones suaves, toasts y diseño adaptable con menú móvil.
- Dashboard: aviso del día, franja de indicadores (total, activos, suspendidos, pendientes de corte, con pagos pendientes), agenda de hoy, pendientes de corte y actividad reciente.
- Clientes: código de cliente, filtros por estado/por cortar/con deuda, búsqueda sin tildes, panel lateral con plan, contacto, conexión y estado en vivo simulado (RX, uptime). Ficha reorganizada en 5 pestañas; se quitaron las pestañas vacías de soporte, notas y documentos.
- Nuevo módulo `/admin/cortes`: por cortar, pago pendiente, suspendidos e historial; suspensión y reconexión con motivo, nota y tarea de campo opcional.
- Tareas: tipos instalación, mantenimiento, soporte, corte, reconexión y otra; vista lista agrupada por día o tablero; estado "en proceso".
- `/admin/cobros` une facturación y pagos; `/admin/red` reemplaza a servicios con equipos de red e integraciones previstas. Las rutas antiguas redirigen.
- Capa `src/integrations` (contratos `NetworkGateway`, `RouterAdapter`, `OltAdapter`, gateway simulado) y modelo de datos ampliado (`CutEvent`, `NetworkDevice`, PPPoE, puerto PON).
- Estado `cortado` reemplazado por `pendiente` (de instalación); "por cortar" se deriva. Datos demo ampliados a 22 clientes con fechas relativas a hoy; clave de almacenamiento `isp-cloud-demo-v2`.
- Planes lee del repositorio (antes leía el mock directamente).

## Agenda y pendientes
- Nuevo módulo `/admin/tareas` con tablero de tarjetas por estado, búsqueda, filtros por tipo y estado, prioridad, responsable, fecha y hora.
- Las tareas pueden quedar generales o asociarse a un cliente; aparecen también en la ficha 360.
- Alta, edición, iniciar, completar/reabrir y eliminación de tareas con persistencia local en el navegador.
- Actualizados `AGENTS.md`, rutas y documentación de clientes.

## Fase 1 - clientes y operación básica
- Búsqueda global Ctrl+K por cliente, identificación, contacto, dirección, datos de conexión y número de factura; accesos a ficha, llamada y WhatsApp.
- Ficha 360 del cliente con saldo, plan, contacto, servicios, facturación y pagos; estados vacíos para soporte, notas y documentos pendientes.
- Formularios para crear/editar clientes y servicios, registrar/editar pagos, validación de teléfono ecuatoriano, cédula/RUC e IP.
- Tabla compartida con orden por columnas y paginación; indicadores y facturación leen los cambios del repositorio demo.
- Repositorio demo con persistencia local en navegador y documentación actualizada de sus límites.

## 0.1.0 - 2026-12-08
- Estructura inicial del proyecto (React, TypeScript, Vite).
- Módulos de lectura con datos simulados: dashboard, clientes, planes, servicios, facturación, pagos.
- Landing pública con SEO (título, descripción, Open Graph, JSON-LD), `robots.txt` y `sitemap.xml`.
- Panel `/admin` con `noindex`.
- Documentación para agentes de IA y desarrolladores.
# Migración Cloudflare — fase inicial
- El frontend existente se movió a `apps/web` y se conservó `npm run dev` como modo local sin API ni base de datos.
- Se añadieron workspaces npm para web, API Hono, esquema Drizzle/D1 y tipos compartidos.
- Se añadió `GET /api/health`, configuración Wrangler para assets SPA, bindings de D1/R2 y un esquema inicial con entidades tenant-scoped.
- Se documentaron los límites de esta fase: sin auth SaaS, CRUD cloud, R2 activo, agente Python ni despliegue.

> Archivado: describe el backend Python y pantallas retiradas en la Beta 0.1.

# Notificaciones por WhatsApp

## Modo local

Durante el desarrollo local, esta pantalla informa que WhatsApp requiere backend. No guarda credenciales de Meta ni envía mensajes desde el navegador. Para habilitarla, configura `VITE_USE_BACKEND=true` y sigue los pasos del backend indicados abajo.

Avisos automáticos por **WhatsApp Cloud API** (Meta) cuando el motor de monitoreo registra un evento. Pantalla en `/admin/notificaciones` (`src/modules/notifications/`), backend en `backend/app/modules/notifications/` y proceso `python -m app.workers.notifier`.

## Flujo
1. El motor de monitoreo (o la API) escribe un evento en `events`.
2. El **notificador** (proceso aparte, cada `ISP_NOTIFIER_INTERVAL_SECONDS` = 5 s) lee los eventos nuevos. La primera vez que arranca empieza desde el último evento existente: no avisa del pasado.
3. Por cada evento busca la **plantilla** asignada a su tipo y los **destinatarios** activos suscritos a ese tipo, y deja un mensaje por destinatario en `notification_messages`.
4. Envía los mensajes pendientes por la Cloud API (`POST /{phone-number-id}/messages`, tipo `template`).
5. Meta informa por el **webhook** si el mensaje se entregó, se leyó o falló.

Si el envío automático está desactivado, los eventos no generan mensajes.

## Pestañas
- **WhatsApp:** credenciales (Phone Number ID, WABA ID, App ID, token de acceso, App Secret, verify token), tiempo de espera entre avisos repetidos, si se avisa de equipos en mantenimiento y activación del envío. Estado de la conexión con **Probar conexión** (consulta el número a Meta y muestra el número visible y el nombre verificado), **Mensaje de prueba** (plantilla `hello_world` por defecto) y datos del webhook.
- **Destinatarios:** nombre, celular (acepta `099…` de Ecuador o formato internacional; se guarda en dígitos, p. ej. `593991234567`), tipos de evento que recibe, en pausa o activo.
- **Plantillas:** una plantilla aprobada por Meta por tipo de evento, con su idioma, el dato que va en cada variable `{{1}}`, `{{2}}`… y, para eventos de equipos, a qué tipos de equipo se aplica. Si el WABA ID está guardado, lista las plantillas de la cuenta (solo las aprobadas se pueden elegir) y muestra una vista previa del cuerpo; si no, el nombre se escribe a mano.
- **Historial:** cada mensaje con su estado (en cola, enviado, entregado, leído, fallido, omitido), intentos, motivo y botón **Reintentar** para los fallidos.

El resumen de arriba muestra el estado de WhatsApp, si el envío está activo, si el notificador está en marcha y los enviados/fallidos de las últimas 24 h. Si el envío está activo y el notificador no corre, aparece un aviso con el comando para iniciarlo.

## Tipos de evento
| Grupo | Eventos |
|---|---|
| Infraestructura | Equipo fuera de línea (OLT, ONU, MikroTik, router, switch, servidor; se filtra por tipo de equipo en la plantilla), conexión recuperada |
| Rendimiento | Latencia elevada, pérdida de paquetes, rendimiento normal |
| Sistema | Error del monitoreo, falla de integración, nuevo dispositivo |

**Falla de integración** (`integration_error`) la registra el notificador cuando Meta rechaza las credenciales al enviar (token vencido o sin permisos) o cuando no puede leer el token guardado porque cambió `ISP_SECRET_KEY`. El mismo error se registra como máximo una vez cada 6 h.

## Variables
| Variable | Contenido |
|---|---|
| `nombre_equipo`, `tipo_equipo`, `ip`, `ubicacion` | Datos del dispositivo |
| `evento`, `mensaje` | Nombre del evento y texto que generó el motor |
| `fecha_hora` | Fecha local (`ISP_TIMEZONE`, por defecto America/Guayaquil), `dd/mm/aaaa hh:mm` |
| `latencia`, `perdida`, `duracion` | Métricas del evento cuando existen (duración de la caída en `device_up`) |

Meta no admite parámetros vacíos ni con saltos de línea: se reemplazan por "—" y espacios. Máximo 10 variables por plantilla.

## Reglas de envío
- **Antirrepetición:** un mensaje por evento y destinatario (restricción única).
- **Tiempo de espera** (`cooldownMinutes`, 15 min): no se repite el mismo tipo de aviso del mismo equipo al mismo destinatario dentro de ese tiempo. El aviso evitado queda en el historial como **omitido** con el motivo.
- **Eventos viejos:** si el notificador estuvo detenido, los eventos de más de `ISP_NOTIFY_MAX_EVENT_AGE_MINUTES` (30) se omiten en vez de enviarse tarde.
- **Mantenimiento:** los equipos en mantenimiento no generan avisos salvo que se active la opción.
- **Reintentos:** errores temporales (red, 5xx, límites de Meta) se reintentan a los 1, 5 y 15 min (4 intentos en total). Los errores definitivos (número que no tiene WhatsApp, plantilla inexistente o con parámetros incorrectos) fallan sin reintentar; el historial muestra la explicación en español y el código de Meta.

## Seguridad
- Las credenciales solo existen en el backend. El token, el App Secret y el verify token se guardan **cifrados** (Fernet) y la API devuelve únicamente sus 4 últimos caracteres (`••••WXYZ`). Al editar, un campo secreto vacío conserva el valor guardado.
- Clave de cifrado: `ISP_SECRET_KEY`. Si no está definida, el backend genera `backend/.secret_key` (solo para desarrollo; la pantalla lo advierte). Si se pierde la clave, hay que volver a escribir las credenciales.
- Webhook: `GET` verifica el `hub.verify_token`; `POST` exige la firma `X-Hub-Signature-256` calculada con el App Secret. Sin App Secret guardado, los avisos de entrega se ignoran.
- Sin login, cualquiera que alcance la API puede ver y cambiar la configuración (no los secretos): no expongas el backend fuera de la red local hasta tener autenticación.

## Puesta en marcha en Meta
1. En Meta for Developers crea una app de tipo Business y agrega el producto WhatsApp.
2. En el Business Manager crea un **usuario del sistema**, asígnale la app y la cuenta de WhatsApp, y genera un **token permanente** con los permisos `whatsapp_business_messaging` y `whatsapp_business_management`.
3. Copia el Phone Number ID y el WABA ID (WhatsApp → Configuración de la API) y guárdalos con el token en ISP Cloud. Pulsa **Probar conexión**.
4. Crea las plantillas en el Administrador de WhatsApp, categoría **Utilidad**, y espera su aprobación. Ejemplo para una caída: `⚠️ {{1}} ({{2}}) está fuera de línea desde {{3}}. Ubicación: {{4}}.`
5. Asigna cada plantilla en la pestaña Plantillas, agrega destinatarios y activa el envío.
6. Webhook (opcional, para ver entregado/leído): define `ISP_PUBLIC_BASE_URL` con una dirección **HTTPS pública**, configura en Meta la URL que muestra la pantalla, el verify token y suscribe el campo `messages`; guarda también el App Secret.
7. Inicia el notificador: `.venv\Scripts\python -m app.workers.notifier` (como servicio: `backend/deploy/isp-cloud-notifier.service`).

En modo de prueba de Meta solo se puede escribir a los números agregados como destinatarios permitidos.

## No implementado
- Evento de **disponibilidad reducida** (umbral de disponibilidad en un periodo): el motor todavía no lo genera.
- Mensajes de texto libre o respuestas a clientes (fuera de la ventana de 24 h Meta exige plantilla; ISP Cloud solo envía plantillas).
- Otros canales (correo, SMS, Telegram) y avisos a clientes del ISP.
- Agrupar varios eventos en un solo mensaje y escalamiento por tiempo sin respuesta.
- Supresión por dependencia (no avisar de equipos detrás de uno caído).

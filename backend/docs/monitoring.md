> Archivado: describe el backend Python y pantallas retiradas en la Beta 0.1.

# Monitoreo

Monitoreo ICMP real de los dispositivos del inventario. Lo produce un **proceso independiente del frontend y de la API** (`backend/app/workers/monitor.py`); la API solo lee lo que ese proceso guarda.

En desarrollo, el modo local viene activado por defecto y no inicia ni simula mediciones. Para usar el proceso real, activa el backend con `VITE_USE_BACKEND=true`; ver `backend/README.md`.

## Cómo funciona
1. Cada `ISP_MONITOR_INTERVAL_SECONDS` (30 s) el motor toma los equipos con monitoreo activado, IP y estado distinto de `inactivo` (todos los tenants).
2. Les hace ping en paralelo (hasta `ISP_MAX_PARALLEL_PINGS`) con el comando `ping` del sistema: `ISP_PING_COUNT` paquetes y `ISP_PING_TIMEOUT_MS` de espera. No requiere permisos de administrador. Una respuesta cuenta solo si la línea trae TTL, así "Host de destino inaccesible" no se toma por respuesta; funciona con la salida en cualquier idioma.
3. Guarda cada medición (`probe_results`: enviados, recibidos, pérdida, RTT mín/media/máx) y aplica la máquina de estados.
4. Escribe un latido (`monitor_heartbeat`) para que la API sepa si el motor está en marcha.

## Estados y umbrales
| Estado | Regla |
|---|---|
| Sin datos aún (`unknown`) | Equipo nuevo, cambió de IP o volvió a monitorearse |
| En línea (`online`) | Responde |
| Fuera de línea (`offline`) | `ISP_FAILURES_TO_DOWN` (3) chequeos seguidos sin ninguna respuesta. La caída se fecha en el primer fallo |
| Recuperado → En línea | `ISP_SUCCESSES_TO_UP` (2) chequeos seguidos con respuesta |
| Degradado (`degraded`) | Responde, pero latencia ≥ `ISP_LATENCY_WARN_MS` (150 ms) o pérdida ≥ `ISP_LOSS_WARN_PCT` (20 %) durante `ISP_DEGRADED_CHECKS` (2) chequeos seguidos |

Exigir varios chequeos seguidos evita alertas por un paquete perdido. Con los valores por defecto, una caída se detecta en unos 60–90 s.

Cada caída abre un **incidente** (`incidents`), que se cierra al recuperarse (`recovered`), al cambiar la IP (`ip_changed`) o al dejar de monitorear el equipo (`monitoring_stopped`). Disponibilidad = % de chequeos con respuesta en el periodo.

## Eventos
Tabla `events`: es el historial para el operador y la cola de entrada del notificador de WhatsApp (ver `notifications.md`).
| Tipo | Severidad |
|---|---|
| `device_down` Equipo fuera de línea | crítico |
| `device_up` Conexión recuperada (con duración de la caída) | resuelto |
| `high_latency` / `packet_loss` | advertencia |
| `performance_recovered` | resuelto |
| `device_registered` Nuevo dispositivo (lo registra la API) | información |
| `monitor_error` Error del motor (una vez por error distinto) | crítico |
| `integration_error` Falla de integración (WhatsApp rechazó las credenciales; lo registra el notificador) | crítico |

## Pantallas
- **Estado de la red** (`/admin`, `modules/monitoring/NetworkStatusPage.tsx`): frase principal, en línea x/y, fuera de línea, disponibilidad 24 h, latencia y pérdida medias, alertas activas, lista "Necesita atención" (caídos primero) y eventos recientes. Si el motor no está en marcha, un aviso lo dice con el comando para iniciarlo; sin mediciones, los conteos se muestran como "—".
- **Ficha del dispositivo**: estado, latencia (mín/máx), pérdida, disponibilidad 24 h y 7 d, "en línea / fuera de línea desde", gráfico de latencia de 24 h o 7 días (franjas de "sin respuesta", umbral, tooltip y tabla de datos), historial de desconexiones y eventos del equipo.
- **Dispositivos**: la columna Monitoreo muestra el estado medido y la latencia, o por qué no se monitorea (Excluido, Sin IP, Inactivo).
- **Eventos** (`/admin/eventos`, `modules/events/EventsPage.tsx`): historial filtrable (caídas, rendimiento, sistema) con "Cargar eventos anteriores".
- El indicador del pie de la barra lateral usa el latido del motor: en marcha, detenido o sin iniciar.

## Tiempo real: sondeo, no WebSocket
Las vistas se refrescan cada 15 s (`LIVE_REFRESH_MS`, solo con la pestaña visible). Como el motor mide cada 30 s, un WebSocket no aportaría datos más frescos y sumaría infraestructura (conexiones persistentes, reconexión, proxy). Se reconsiderará si el intervalo baja a pocos segundos o cuando haya muchos usuarios simultáneos.

## API
`GET /api/monitoring/status`, `/overview`, `/states`, `/devices/{id}?hours=24` y `GET /api/events`. Detalle en `backend/README.md`.

## Pendiente (no simulado)
SNMP (tráfico, CPU, potencia óptica), API de RouterOS y APIs de OLT por fabricante: se agregarán como nuevas sondas que implementen el mismo protocolo `Prober` (`app/modules/monitoring/prober.py`). La supresión de alertas por dependencia (equipo hijo de uno caído) aún no existe: los datos de dependencia ya están en el inventario.

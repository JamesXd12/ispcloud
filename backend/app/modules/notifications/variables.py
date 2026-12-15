"""
Variables de ISP Cloud que se pueden poner en los parámetros de una plantilla de WhatsApp.

Meta numera los parámetros del cuerpo como {{1}}, {{2}}…; cada regla guarda la lista
ordenada de variables, p. ej. ["nombre_equipo", "ip", "fecha_hora"] → {{1}}=nombre, {{2}}=IP…
"""
import re
from datetime import datetime
from zoneinfo import ZoneInfo

from app.core.config import settings
from app.core.timeutil import as_utc
from app.modules.events.models import Event, EventType

VARIABLES: dict[str, str] = {
    "nombre_equipo": "Nombre del equipo",
    "tipo_equipo": "Tipo de equipo",
    "ip": "Dirección IP",
    "ubicacion": "Ubicación",
    "evento": "Tipo de evento",
    "mensaje": "Mensaje del evento",
    "fecha_hora": "Fecha y hora",
    "latencia": "Latencia",
    "perdida": "Pérdida de paquetes",
    "duracion": "Duración de la caída",
}

EVENT_LABELS: dict[EventType, str] = {
    EventType.device_down: "Equipo fuera de línea",
    EventType.device_up: "Conexión recuperada",
    EventType.high_latency: "Latencia elevada",
    EventType.packet_loss: "Pérdida de paquetes",
    EventType.performance_recovered: "Rendimiento normal",
    EventType.device_registered: "Nuevo dispositivo",
    EventType.monitor_error: "Error del monitoreo",
    EventType.integration_error: "Falla de integración",
}

KIND_LABELS = {"olt": "OLT", "onu": "ONU/ONT", "mikrotik": "MikroTik", "router": "Router",
               "switch": "Switch", "server": "Servidor", "other": "Otro"}

# Sugerencia inicial por tipo de evento (el operador la ajusta a su plantilla aprobada).
SUGGESTED: dict[EventType, list[str]] = {
    EventType.device_down: ["nombre_equipo", "ip", "ubicacion", "fecha_hora"],
    EventType.device_up: ["nombre_equipo", "ip", "duracion", "fecha_hora"],
    EventType.high_latency: ["nombre_equipo", "ip", "latencia", "fecha_hora"],
    EventType.packet_loss: ["nombre_equipo", "ip", "perdida", "fecha_hora"],
    EventType.performance_recovered: ["nombre_equipo", "ip", "fecha_hora"],
    EventType.device_registered: ["nombre_equipo", "tipo_equipo", "ip"],
    EventType.monitor_error: ["mensaje", "fecha_hora"],
    EventType.integration_error: ["mensaje", "fecha_hora"],
}

EMPTY = "—"


def _duration(seconds: float) -> str:
    s = int(seconds)
    days, hours, minutes = s // 86400, (s % 86400) // 3600, (s % 3600) // 60
    if days:
        return f"{days} d {hours} h" if hours else f"{days} d"
    if hours:
        return f"{hours} h {minutes} min" if minutes else f"{hours} h"
    return f"{minutes} min" if minutes else f"{s} s"


def _number(value, unit: str) -> str:
    if value is None:
        return EMPTY
    return f"{float(value):.1f}".rstrip("0").rstrip(".").replace(".", ",") + f" {unit}"


def format_local(moment: datetime) -> str:
    return as_utc(moment).astimezone(ZoneInfo(settings.timezone)).strftime("%d/%m/%Y %H:%M")


def clean_parameter(value: str) -> str:
    """Meta rechaza parámetros vacíos, con saltos de línea, tabulaciones o más de 4 espacios seguidos."""
    text = re.sub(r"[\r\n\t]+", " ", str(value))
    text = re.sub(r" {4,}", "   ", text).strip()
    return text[:1000] or EMPTY


def event_values(event: Event) -> dict[str, str]:
    details = event.details or {}
    downtime = details.get("downtimeSeconds")
    return {
        "nombre_equipo": event.device_name or EMPTY,
        "tipo_equipo": KIND_LABELS.get(details.get("kind"), EMPTY),
        "ip": details.get("ip") or EMPTY,
        "ubicacion": details.get("location") or EMPTY,
        "evento": EVENT_LABELS.get(event.type, str(event.type)),
        "mensaje": event.message,
        "fecha_hora": format_local(event.created_at),
        "latencia": _number(details.get("latencyMs"), "ms"),
        "perdida": _number(details.get("lossPct"), "%"),
        "duracion": _duration(downtime) if downtime is not None else EMPTY,
    }


def render_parameters(event: Event, variables: list[str]) -> list[str]:
    values = event_values(event)
    return [clean_parameter(values.get(name, EMPTY)) for name in variables]

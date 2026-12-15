"""Alta y consulta de eventos."""
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.timeutil import utcnow
from app.modules.events.models import Event, EventSeverity, EventType

SEVERITY_BY_TYPE: dict[EventType, EventSeverity] = {
    EventType.device_down: EventSeverity.critical,
    EventType.device_up: EventSeverity.ok,
    EventType.high_latency: EventSeverity.warning,
    EventType.packet_loss: EventSeverity.warning,
    EventType.performance_recovered: EventSeverity.ok,
    EventType.device_registered: EventSeverity.info,
    EventType.monitor_error: EventSeverity.critical,
    EventType.integration_error: EventSeverity.critical,
}


def record_event(db: Session, tenant_id: str, type_: EventType, message: str, *, device=None,
                 details: dict | None = None, at: datetime | None = None) -> Event:
    """Agrega un evento a la sesión (lo confirma quien llama, junto con el cambio que lo origina)."""
    event = Event(
        tenant_id=tenant_id, type=type_, severity=SEVERITY_BY_TYPE[type_], message=message,
        device_id=device.id if device is not None else None, device_name=device.name if device is not None else None,
        details=details, created_at=at or utcnow(),
    )
    db.add(event)
    return event


def list_events(db: Session, tenant_id: str, *, limit: int = 50, before_id: int | None = None,
                device_id: str | None = None, types: list[EventType] | None = None) -> list[Event]:
    """Eventos del más nuevo al más viejo. `before_id` pagina hacia atrás."""
    stmt = select(Event).where(Event.tenant_id == tenant_id)
    if device_id:
        stmt = stmt.where(Event.device_id == device_id)
    if types:
        stmt = stmt.where(Event.type.in_(types))
    if before_id:
        stmt = stmt.where(Event.id < before_id)
    return list(db.scalars(stmt.order_by(Event.id.desc()).limit(limit)))

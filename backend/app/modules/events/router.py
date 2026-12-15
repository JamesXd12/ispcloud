"""GET /api/events: historial de eventos."""
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.schemas import CamelModel, UtcDateTime
from app.core.tenancy import get_tenant_id
from app.modules.events import service
from app.modules.events.models import EventSeverity, EventType

router = APIRouter(prefix="/api/events", tags=["events"])


class EventOut(CamelModel):
    id: int
    type: EventType
    severity: EventSeverity
    device_id: str | None
    device_name: str | None
    message: str
    details: dict | None
    created_at: UtcDateTime


@router.get("", response_model=list[EventOut])
def list_events(limit: int = Query(50, ge=1, le=200), before_id: int | None = Query(None, alias="beforeId"),
                device_id: str | None = Query(None, alias="deviceId"), type: list[EventType] | None = Query(None),
                db: Session = Depends(get_db), tenant_id: str = Depends(get_tenant_id)):
    return service.list_events(db, tenant_id, limit=limit, before_id=before_id, device_id=device_id, types=type)

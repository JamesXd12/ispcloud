"""Endpoints de lectura del monitoreo: /api/monitoring/*. Los datos los produce app/workers/monitor.py."""
from fastapi import APIRouter, Depends, Query
from pydantic import Field
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.schemas import CamelModel, UtcDateTime
from app.core.tenancy import get_tenant_id
from app.modules.auth.deps import current_user
from app.modules.devices.models import DeviceKind
from app.modules.devices.service import get_device
from app.modules.events.router import EventOut
from app.modules.monitoring import queries
from app.modules.monitoring.models import LinkState

# Todo el monitoreo exige sesión (cualquier rol).
router = APIRouter(prefix="/api/monitoring", tags=["monitoring"], dependencies=[Depends(current_user)])


class MonitorStatusOut(CamelModel):
    running: bool
    last_cycle_at: UtcDateTime | None
    started_at: UtcDateTime | None
    interval_seconds: int | None
    devices_checked: int
    cycle_duration_ms: int | None
    probe_method: str | None
    last_error: str | None


class StateFields(CamelModel):
    state: LinkState
    since: UtcDateTime | None
    up_since: UtcDateTime | None
    last_check_at: UtcDateTime | None
    latency_ms: float | None
    loss_pct: float | None


class DeviceStateOut(StateFields):
    device_id: str


class AlertOut(StateFields):
    device_id: str
    name: str
    kind: DeviceKind
    ip_address: str | None
    location: str | None
    maintenance: bool


class OverviewOut(CamelModel):
    overall: str
    monitored: int
    online: int
    degraded: int
    offline: int
    unknown: int
    availability_24h: float | None = Field(alias="availability24h")
    avg_latency_ms: float | None
    avg_loss_pct: float | None
    alerts: list[AlertOut]
    recent_events: list[EventOut]


class SeriesPoint(CamelModel):
    at: UtcDateTime
    latency_ms: float | None
    loss_pct: float
    down: bool


class IncidentOut(CamelModel):
    id: int
    started_at: UtcDateTime
    ended_at: UtcDateTime | None
    resolution: str | None
    duration_seconds: int


class DeviceMonitoringOut(StateFields):
    device_id: str
    monitored: bool
    last_rtt_min_ms: float | None
    last_rtt_max_ms: float | None
    last_error: str | None
    availability_24h: float | None = Field(alias="availability24h")
    availability_7d: float | None = Field(alias="availability7d")
    latency_warn_ms: float
    loss_warn_pct: float
    series: list[SeriesPoint]
    incidents: list[IncidentOut]


@router.get("/status", response_model=MonitorStatusOut)
def status(db: Session = Depends(get_db)):
    """Si el proceso de monitoreo está en marcha (según su último latido)."""
    return queries.monitor_status(db)


@router.get("/overview", response_model=OverviewOut)
def overview(db: Session = Depends(get_db), tenant_id: str = Depends(get_tenant_id)):
    return queries.overview(db, tenant_id)


@router.get("/states", response_model=list[DeviceStateOut])
def states(db: Session = Depends(get_db), tenant_id: str = Depends(get_tenant_id)):
    return queries.device_states(db, tenant_id)


@router.get("/devices/{device_id}", response_model=DeviceMonitoringOut)
def device_detail(device_id: str, hours: int = Query(24, ge=1, le=24 * 30), db: Session = Depends(get_db),
                  tenant_id: str = Depends(get_tenant_id)):
    return queries.device_monitoring(db, get_device(db, tenant_id, device_id), hours)

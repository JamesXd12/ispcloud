"""
Registro de eventos de la plataforma (caídas, recuperaciones, rendimiento, sistema).

Es el historial que ve el operador y la cola de la que lee el notificador
(app/workers/notifier.py). Se guarda una copia del nombre del equipo para que el
historial siga siendo legible aunque el equipo se elimine.
"""
import enum
from datetime import datetime

from sqlalchemy import JSON, DateTime, Enum, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, utcnow


class EventType(str, enum.Enum):
    device_down = "device_down"
    device_up = "device_up"
    high_latency = "high_latency"
    packet_loss = "packet_loss"
    performance_recovered = "performance_recovered"
    device_registered = "device_registered"
    monitor_error = "monitor_error"
    integration_error = "integration_error"


class EventSeverity(str, enum.Enum):
    critical = "critical"
    warning = "warning"
    info = "info"
    ok = "ok"


class Event(Base):
    __tablename__ = "events"
    __table_args__ = (Index("ix_events_tenant_created", "tenant_id", "created_at"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    tenant_id: Mapped[str] = mapped_column(String(64))
    type: Mapped[EventType] = mapped_column(Enum(EventType, native_enum=False, length=32))
    severity: Mapped[EventSeverity] = mapped_column(Enum(EventSeverity, native_enum=False, length=16))
    device_id: Mapped[str | None] = mapped_column(ForeignKey("devices.id", ondelete="SET NULL"), index=True)
    device_name: Mapped[str | None] = mapped_column(String(120))
    message: Mapped[str] = mapped_column(Text)
    details: Mapped[dict | None] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

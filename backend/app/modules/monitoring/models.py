"""Tablas del monitoreo: mediciones, estado actual por equipo, caídas y latido del motor."""
import enum
from datetime import datetime

from sqlalchemy import DateTime, Enum, Float, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, utcnow


class LinkState(str, enum.Enum):
    online = "online"
    degraded = "degraded"   # responde, pero con latencia o pérdida altas
    offline = "offline"
    unknown = "unknown"     # aún sin suficientes mediciones


class ProbeResult(Base):
    """Resultado de un chequeo ICMP (N pings) a un equipo."""
    __tablename__ = "probe_results"
    __table_args__ = (Index("ix_probe_results_device_checked", "device_id", "checked_at"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    tenant_id: Mapped[str] = mapped_column(String(64))
    device_id: Mapped[str] = mapped_column(ForeignKey("devices.id", ondelete="CASCADE"))
    checked_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    sent: Mapped[int] = mapped_column(Integer)
    received: Mapped[int] = mapped_column(Integer)
    loss_pct: Mapped[float] = mapped_column(Float)
    rtt_min_ms: Mapped[float | None] = mapped_column(Float)
    rtt_avg_ms: Mapped[float | None] = mapped_column(Float)
    rtt_max_ms: Mapped[float | None] = mapped_column(Float)
    error: Mapped[str | None] = mapped_column(String(200))


class DeviceState(Base):
    """Estado actual de cada equipo monitoreado y contadores de la máquina de estados."""
    __tablename__ = "device_states"

    device_id: Mapped[str] = mapped_column(ForeignKey("devices.id", ondelete="CASCADE"), primary_key=True)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True)
    state: Mapped[LinkState] = mapped_column(Enum(LinkState, native_enum=False, length=16), default=LinkState.unknown)
    state_since: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    # Desde cuándo responde sin interrupción (no cambia entre online y degraded).
    up_since: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Primer chequeo fallido de la racha actual (inicio real de la caída).
    failing_since: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    consecutive_failures: Mapped[int] = mapped_column(Integer, default=0)
    consecutive_successes: Mapped[int] = mapped_column(Integer, default=0)
    consecutive_degraded: Mapped[int] = mapped_column(Integer, default=0)
    last_check_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_rtt_avg_ms: Mapped[float | None] = mapped_column(Float)
    last_loss_pct: Mapped[float | None] = mapped_column(Float)
    # IP con la que se calcularon los contadores; si cambia, el estado se reinicia.
    checked_ip: Mapped[str | None] = mapped_column(String(45))


class Incident(Base):
    """Periodo en que un equipo estuvo fuera de línea (historial de desconexiones)."""
    __tablename__ = "incidents"
    __table_args__ = (Index("ix_incidents_device_started", "device_id", "started_at"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    tenant_id: Mapped[str] = mapped_column(String(64))
    device_id: Mapped[str] = mapped_column(ForeignKey("devices.id", ondelete="CASCADE"))
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # recovered: volvió a responder; monitoring_stopped: se dejó de monitorear antes de recuperarse.
    resolution: Mapped[str | None] = mapped_column(String(32))


class MonitorHeartbeat(Base):
    """Latido del proceso de monitoreo: permite saber si está en marcha."""
    __tablename__ = "monitor_heartbeat"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    last_cycle_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    cycle_duration_ms: Mapped[int] = mapped_column(Integer)
    devices_checked: Mapped[int] = mapped_column(Integer)
    interval_seconds: Mapped[int] = mapped_column(Integer)
    probe_method: Mapped[str] = mapped_column(String(32))
    last_error: Mapped[str | None] = mapped_column(Text)

"""Tabla de dispositivos de red (inventario monitoreable de la infraestructura)."""
import enum
import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, Enum, Float, ForeignKey, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, utcnow


class DeviceKind(str, enum.Enum):
    olt = "olt"
    onu = "onu"
    mikrotik = "mikrotik"
    router = "router"
    switch = "switch"
    server = "server"
    other = "other"


class DeviceStatus(str, enum.Enum):
    """Estado administrativo decidido por el operador (no es el estado de red medido)."""
    activo = "activo"
    mantenimiento = "mantenimiento"
    inactivo = "inactivo"


class Device(Base):
    __tablename__ = "devices"
    __table_args__ = (UniqueConstraint("tenant_id", "ip_address", name="uq_devices_tenant_ip"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    tenant_id: Mapped[str] = mapped_column(String(64), index=True)
    kind: Mapped[DeviceKind] = mapped_column(Enum(DeviceKind, native_enum=False, length=16))
    name: Mapped[str] = mapped_column(String(120))
    brand: Mapped[str | None] = mapped_column(String(80))
    model: Mapped[str | None] = mapped_column(String(80))
    # Opcional: muchas ONU no tienen IP de gestión. Sin IP no se puede monitorear por ping.
    ip_address: Mapped[str | None] = mapped_column(String(45))
    mac_address: Mapped[str | None] = mapped_column(String(17))
    serial_number: Mapped[str | None] = mapped_column(String(80))
    location: Mapped[str | None] = mapped_column(String(160))
    latitude: Mapped[float | None] = mapped_column(Float)
    longitude: Mapped[float | None] = mapped_column(Float)
    description: Mapped[str | None] = mapped_column(Text)
    status: Mapped[DeviceStatus] = mapped_column(Enum(DeviceStatus, native_enum=False, length=16), default=DeviceStatus.activo)
    # El motor de monitoreo (fase 5) solo vigilará equipos con esta marca y con IP.
    monitoring_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    # Equipo del que depende (p. ej. ONU → OLT). Base para la topología de la etapa 2.
    parent_id: Mapped[str | None] = mapped_column(ForeignKey("devices.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

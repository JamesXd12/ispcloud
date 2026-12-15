"""
Notificaciones por WhatsApp Cloud API.

- WhatsAppConfig: credenciales por tenant. Token, app secret y verify token se guardan
  cifrados (app/core/crypto.py) y la API nunca los devuelve completos.
- Recipient: a quién avisar y de qué tipos de evento.
- NotificationRule: qué plantilla aprobada por Meta se usa para cada tipo de evento y
  qué variable de ISP Cloud va en cada parámetro {{1}}, {{2}}…
- NotificationMessage: historial de envíos (también la cola de reintentos).
- NotifierState: hasta qué evento se procesó y latido del proceso notificador.
"""
import enum
import uuid
from datetime import datetime

from sqlalchemy import JSON, Boolean, DateTime, Enum, ForeignKey, Index, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, utcnow
from app.modules.events.models import EventType


class ConnectionStatus(str, enum.Enum):
    unchecked = "unchecked"  # sin probar desde el último cambio de credenciales
    ok = "ok"
    error = "error"


class WhatsAppConfig(Base):
    __tablename__ = "whatsapp_configs"

    tenant_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    phone_number_id: Mapped[str | None] = mapped_column(String(32), index=True)
    waba_id: Mapped[str | None] = mapped_column(String(32))
    app_id: Mapped[str | None] = mapped_column(String(32))
    access_token_enc: Mapped[str | None] = mapped_column(Text)
    app_secret_enc: Mapped[str | None] = mapped_column(Text)
    verify_token_enc: Mapped[str | None] = mapped_column(Text)
    # Minutos sin repetir el mismo aviso (mismo equipo, tipo y destinatario).
    cooldown_minutes: Mapped[int] = mapped_column(Integer, default=15)
    notify_maintenance: Mapped[bool] = mapped_column(Boolean, default=False)
    status: Mapped[ConnectionStatus] = mapped_column(Enum(ConnectionStatus, native_enum=False, length=16), default=ConnectionStatus.unchecked)
    status_message: Mapped[str | None] = mapped_column(Text)
    checked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    display_phone_number: Mapped[str | None] = mapped_column(String(32))
    verified_name: Mapped[str | None] = mapped_column(String(120))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class Recipient(Base):
    __tablename__ = "notification_recipients"
    __table_args__ = (UniqueConstraint("tenant_id", "phone", name="uq_recipients_tenant_phone"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    tenant_id: Mapped[str] = mapped_column(String(64), index=True)
    name: Mapped[str] = mapped_column(String(120))
    # Formato internacional sin "+": 593991234567.
    phone: Mapped[str] = mapped_column(String(20))
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    event_types: Mapped[list[str]] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class NotificationRule(Base):
    __tablename__ = "notification_rules"
    __table_args__ = (UniqueConstraint("tenant_id", "event_type", name="uq_rules_tenant_event"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    tenant_id: Mapped[str] = mapped_column(String(64))
    event_type: Mapped[EventType] = mapped_column(Enum(EventType, native_enum=False, length=32))
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    template_name: Mapped[str] = mapped_column(String(512))
    language: Mapped[str] = mapped_column(String(16))
    # Variables de ISP Cloud en orden: la primera va en {{1}}, la segunda en {{2}}…
    variables: Mapped[list[str]] = mapped_column(JSON, default=list)
    # Tipos de equipo a los que aplica (vacío = todos). P. ej. solo OLT y MikroTik.
    device_kinds: Mapped[list[str]] = mapped_column(JSON, default=list)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class MessageStatus(str, enum.Enum):
    pending = "pending"      # en cola (o esperando reintento)
    sent = "sent"            # aceptado por WhatsApp
    delivered = "delivered"  # entregado al teléfono (webhook)
    read = "read"            # leído (webhook)
    failed = "failed"
    skipped = "skipped"      # no se envió a propósito (pausa, mantenimiento, evento antiguo)


class NotificationMessage(Base):
    __tablename__ = "notification_messages"
    __table_args__ = (
        UniqueConstraint("event_id", "recipient_id", name="uq_messages_event_recipient"),
        Index("ix_messages_tenant_id", "tenant_id", "id"),
        Index("ix_messages_queue", "status", "next_attempt_at"),
        Index("ix_messages_cooldown", "recipient_id", "event_type", "device_id", "created_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    tenant_id: Mapped[str] = mapped_column(String(64))
    event_id: Mapped[int | None] = mapped_column(ForeignKey("events.id", ondelete="SET NULL"))
    event_type: Mapped[str | None] = mapped_column(String(32))
    device_id: Mapped[str | None] = mapped_column(ForeignKey("devices.id", ondelete="SET NULL"))
    recipient_id: Mapped[str | None] = mapped_column(ForeignKey("notification_recipients.id", ondelete="SET NULL"))
    recipient_name: Mapped[str] = mapped_column(String(120))
    phone: Mapped[str] = mapped_column(String(20))
    template_name: Mapped[str] = mapped_column(String(512))
    language: Mapped[str] = mapped_column(String(16))
    parameters: Mapped[list[str]] = mapped_column(JSON, default=list)
    status: Mapped[MessageStatus] = mapped_column(Enum(MessageStatus, native_enum=False, length=16))
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    next_attempt_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    wa_message_id: Mapped[str | None] = mapped_column(String(128), index=True)
    error: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class NotifierState(Base):
    """Una sola fila (id=1): cursor sobre `events` y latido del notificador."""
    __tablename__ = "notifier_state"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    last_event_id: Mapped[int] = mapped_column(Integer, default=0)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_run_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    interval_seconds: Mapped[int] = mapped_column(Integer, default=5)
    last_error: Mapped[str | None] = mapped_column(Text)

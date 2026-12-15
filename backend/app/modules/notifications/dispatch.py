"""
Lógica del notificador (la ejecuta app/workers/notifier.py).

1. plan_new_events: lee los eventos nuevos (cursor en notifier_state) y, si hay una regla
   activa y destinatarios suscritos, crea un mensaje por destinatario. Un evento genera
   como máximo un mensaje por destinatario (restricción única event_id + recipient_id).
   Se registran como "omitidos", con su motivo, los avisos en pausa (mismo equipo y tipo
   dentro de cooldown_minutes), de equipos en mantenimiento o de eventos demasiado viejos.
2. send_due: envía los mensajes pendientes. Las fallas temporales se reintentan con espera
   creciente; las definitivas quedan como fallidas con el motivo que dio Meta.
"""
import logging
from dataclasses import dataclass, field
from datetime import datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.errors import AppError
from app.core.timeutil import as_utc, utcnow
from app.modules.events.models import Event, EventType
from app.modules.events.service import record_event
from app.modules.notifications import service, whatsapp
from app.modules.notifications.models import (
    ConnectionStatus, MessageStatus, NotificationMessage, NotificationRule, NotifierState, Recipient, WhatsAppConfig,
)
from app.modules.notifications.variables import render_parameters

log = logging.getLogger("isp_cloud.notifier")

# Espera antes del 2.º, 3.º y 4.º intento. Tras el último, el mensaje queda fallido.
RETRY_DELAYS = (timedelta(minutes=1), timedelta(minutes=5), timedelta(minutes=15))
MAX_ATTEMPTS = len(RETRY_DELAYS) + 1
ACTIVE_STATUSES = (MessageStatus.pending, MessageStatus.sent, MessageStatus.delivered, MessageStatus.read)


@dataclass
class RunReport:
    planned: int = 0
    skipped: int = 0
    sent: int = 0
    failed: int = 0
    retried: int = 0
    errors: list[str] = field(default_factory=list)


def get_state(db: Session) -> NotifierState:
    """Primera ejecución: arranca desde el último evento existente (no envía el historial viejo)."""
    state = db.get(NotifierState, 1)
    if state is None:
        last = db.scalar(select(func.max(Event.id))) or 0
        state = NotifierState(id=1, last_event_id=last)
        db.add(state)
        db.flush()
    return state


def _cooldown_active(db: Session, recipient: Recipient, event: Event, minutes: int, now: datetime) -> bool:
    if minutes <= 0:
        return False
    device_filter = (NotificationMessage.device_id == event.device_id if event.device_id
                     else NotificationMessage.device_id.is_(None))
    return db.scalar(select(func.count()).select_from(NotificationMessage).where(
        NotificationMessage.recipient_id == recipient.id,
        NotificationMessage.event_type == event.type.value,
        device_filter,
        NotificationMessage.status.in_(ACTIVE_STATUSES),
        NotificationMessage.event_id != event.id,
        NotificationMessage.created_at >= now - timedelta(minutes=minutes),
    )) > 0


def plan_event(db: Session, event: Event, config: WhatsAppConfig, now: datetime, report: RunReport) -> None:
    rule = db.scalar(select(NotificationRule).where(
        NotificationRule.tenant_id == event.tenant_id, NotificationRule.event_type == event.type, NotificationRule.enabled.is_(True)))
    if rule is None:
        return
    details = event.details or {}
    if rule.device_kinds and details.get("kind") not in rule.device_kinds:
        return
    recipients = [r for r in db.scalars(select(Recipient).where(Recipient.tenant_id == event.tenant_id, Recipient.enabled.is_(True)))
                  if event.type.value in (r.event_types or [])]
    if not recipients:
        return

    common_reason = None
    if now - as_utc(event.created_at) > timedelta(minutes=settings.notify_max_event_age_minutes):
        common_reason = "No se envió: el evento es antiguo (el notificador no estaba en marcha cuando ocurrió)."
    elif details.get("maintenance") and not config.notify_maintenance:
        common_reason = "No se envió: el equipo está en mantenimiento."
    parameters = render_parameters(event, rule.variables or [])

    for recipient in recipients:
        reason = common_reason
        if reason is None and _cooldown_active(db, recipient, event, config.cooldown_minutes, now):
            reason = f"No se envió: ya se avisó lo mismo de este equipo hace menos de {config.cooldown_minutes} min."
        db.add(NotificationMessage(
            tenant_id=event.tenant_id, event_id=event.id, event_type=event.type.value, device_id=event.device_id,
            recipient_id=recipient.id, recipient_name=recipient.name, phone=recipient.phone,
            template_name=rule.template_name, language=rule.language, parameters=parameters,
            status=MessageStatus.skipped if reason else MessageStatus.pending, error=reason, next_attempt_at=None if reason else now,
            created_at=now,
        ))
        db.flush()  # para que el cooldown vea este mensaje al procesar el siguiente evento
        if reason:
            report.skipped += 1
        else:
            report.planned += 1


def plan_new_events(db: Session, now: datetime, report: RunReport, batch: int = 200) -> None:
    state = get_state(db)
    events = list(db.scalars(select(Event).where(Event.id > state.last_event_id).order_by(Event.id).limit(batch)))
    configs: dict[str, WhatsAppConfig | None] = {}
    for event in events:
        if event.tenant_id not in configs:
            configs[event.tenant_id] = db.get(WhatsAppConfig, event.tenant_id)
        config = configs[event.tenant_id]
        if config is not None and config.enabled:
            plan_event(db, event, config, now, report)
        state.last_event_id = event.id
    db.commit()


INTEGRATION_EVENT_REPEAT = timedelta(hours=6)


def _report_integration_error(db: Session, config: WhatsAppConfig, error: str) -> None:
    """Marca la conexión con error y deja un evento (el mismo error, como máximo cada 6 h)."""
    config.status, config.status_message, config.checked_at = ConnectionStatus.error, error, utcnow()
    last = db.scalar(select(Event).where(
        Event.tenant_id == config.tenant_id, Event.type == EventType.integration_error,
    ).order_by(Event.id.desc()).limit(1))
    if last is not None and (last.details or {}).get("error") == error \
            and utcnow() - as_utc(last.created_at) < INTEGRATION_EVENT_REPEAT:
        return
    record_event(db, config.tenant_id, EventType.integration_error,
                 "WhatsApp rechazó el envío de notificaciones. Revisa la configuración en Notificaciones.",
                 details={"integration": "whatsapp", "error": error})


def send_due(db: Session, now: datetime, report: RunReport, batch: int = 50) -> None:
    due = list(db.scalars(select(NotificationMessage).where(
        NotificationMessage.status == MessageStatus.pending, NotificationMessage.next_attempt_at <= now,
    ).order_by(NotificationMessage.id).limit(batch)))
    clients: dict[str, whatsapp.WhatsAppClient | None] = {}
    try:
        for message in due:
            config = db.get(WhatsAppConfig, message.tenant_id)
            if config is None or not config.enabled:
                message.status, message.error = MessageStatus.skipped, "No se envió: las notificaciones están desactivadas."
                report.skipped += 1
                db.commit()
                continue
            if message.tenant_id not in clients:
                try:
                    clients[message.tenant_id] = service.make_client(service.credentials_for(config))
                except AppError as exc:  # credenciales incompletas o ilegibles (clave de cifrado cambiada)
                    clients[message.tenant_id] = None
                    report.errors.append(exc.message)
                    _report_integration_error(db, config, exc.message)
            client = clients[message.tenant_id]
            message.attempts += 1
            if client is None:
                message.status, message.error = MessageStatus.failed, "Faltan credenciales de WhatsApp o no se pueden leer."
                report.failed += 1
                db.commit()
                continue
            try:
                message.wa_message_id = client.send_template(message.phone, message.template_name, message.language, message.parameters)
                message.status, message.sent_at, message.error = MessageStatus.sent, utcnow(), None
                if config.status != ConnectionStatus.ok:
                    config.status, config.status_message, config.checked_at = ConnectionStatus.ok, None, utcnow()
                report.sent += 1
            except whatsapp.WhatsAppError as exc:
                message.error = exc.message
                if exc.retryable and message.attempts < MAX_ATTEMPTS:
                    message.next_attempt_at = now + RETRY_DELAYS[message.attempts - 1]
                    report.retried += 1
                else:
                    message.status = MessageStatus.failed
                    report.failed += 1
                if exc.auth:
                    _report_integration_error(db, config, exc.message)
            db.commit()  # uno por uno: si el proceso cae, no se reenvía lo ya enviado
    finally:
        for client in clients.values():
            if client is not None:
                client.close()


def run_once(db: Session, now: datetime | None = None) -> RunReport:
    report = RunReport()
    now = now or utcnow()
    plan_new_events(db, now, report)
    send_due(db, now, report)
    return report

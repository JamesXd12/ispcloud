"""Reglas de negocio de notificaciones: configuración, destinatarios, plantillas e historial."""
import re
from datetime import timedelta

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core import crypto
from app.core.config import settings
from app.core.errors import AppError
from app.core.timeutil import as_utc, utcnow
from app.modules.events.models import EventType
from app.modules.notifications import whatsapp
from app.modules.notifications.models import (
    ConnectionStatus, MessageStatus, NotificationMessage, NotificationRule, NotifierState, Recipient, WhatsAppConfig,
)
from app.modules.notifications.schemas import RecipientIn, RuleIn, TestMessageIn, WhatsAppConfigIn
from app.modules.notifications.variables import SUGGESTED

WEBHOOK_PATH = "/api/notifications/whatsapp/webhook"
# El notificador se considera detenido si no da señales en este tiempo.
NOTIFIER_STALE_SECONDS = 60


# ── Configuración de WhatsApp ─────────────────────────────────────────────

def get_config(db: Session, tenant_id: str) -> WhatsAppConfig | None:
    return db.get(WhatsAppConfig, tenant_id)


def _decrypt_or_none(value: str | None) -> str | None:
    if not value:
        return None
    try:
        return crypto.decrypt(value)
    except crypto.SecretError:
        return None


def config_out(config: WhatsAppConfig | None) -> dict:
    base_url = (settings.public_base_url or "").rstrip("/")
    out = {
        "enabled": False, "phone_number_id": None, "waba_id": None, "app_id": None,
        "api_version": settings.whatsapp_api_version,
        "has_access_token": False, "access_token_hint": None, "has_app_secret": False,
        "has_verify_token": False, "verify_token_hint": None,
        "webhook_path": WEBHOOK_PATH, "webhook_url": f"{base_url}{WEBHOOK_PATH}" if base_url else None,
        "cooldown_minutes": 15, "notify_maintenance": False,
        "status": ConnectionStatus.unchecked, "status_message": None, "checked_at": None,
        "display_phone_number": None, "verified_name": None, "secret_key_source": crypto.key_source(),
    }
    if config is None:
        return out
    token = _decrypt_or_none(config.access_token_enc)
    verify = _decrypt_or_none(config.verify_token_enc)
    out.update({
        "enabled": config.enabled, "phone_number_id": config.phone_number_id, "waba_id": config.waba_id, "app_id": config.app_id,
        "has_access_token": bool(config.access_token_enc), "access_token_hint": crypto.mask(token) if token else None,
        "has_app_secret": bool(config.app_secret_enc),
        "has_verify_token": bool(config.verify_token_enc), "verify_token_hint": crypto.mask(verify) if verify else None,
        "cooldown_minutes": config.cooldown_minutes, "notify_maintenance": config.notify_maintenance,
        "status": config.status, "status_message": config.status_message, "checked_at": config.checked_at,
        "display_phone_number": config.display_phone_number, "verified_name": config.verified_name,
    })
    if config.access_token_enc and token is None:
        out["status"] = ConnectionStatus.error
        out["status_message"] = "No se puede leer el token guardado: la clave ISP_SECRET_KEY cambió. Vuelve a ingresarlo."
    return out


def save_config(db: Session, tenant_id: str, data: WhatsAppConfigIn) -> WhatsAppConfig:
    config = get_config(db, tenant_id) or WhatsAppConfig(tenant_id=tenant_id)
    credentials_changed = (
        data.phone_number_id != config.phone_number_id or data.waba_id != config.waba_id or data.access_token is not None
    )
    if data.enabled:
        missing = {}
        if not data.phone_number_id:
            missing["phoneNumberId"] = "Obligatorio para activar las notificaciones."
        if data.access_token is None and not config.access_token_enc:
            missing["accessToken"] = "Obligatorio para activar las notificaciones."
        if missing:
            raise AppError("Faltan datos para activar las notificaciones.", fields=missing)

    config.enabled = data.enabled
    config.phone_number_id = data.phone_number_id
    config.waba_id = data.waba_id
    config.app_id = data.app_id
    config.cooldown_minutes = data.cooldown_minutes
    config.notify_maintenance = data.notify_maintenance
    if data.access_token is not None:
        config.access_token_enc = crypto.encrypt(data.access_token)
    if data.app_secret is not None:
        config.app_secret_enc = crypto.encrypt(data.app_secret)
    if data.verify_token is not None:
        config.verify_token_enc = crypto.encrypt(data.verify_token)
    if credentials_changed:
        config.status, config.status_message, config.checked_at = ConnectionStatus.unchecked, None, None
        config.display_phone_number = config.verified_name = None
    db.add(config)
    db.commit()
    db.refresh(config)
    return config


def clear_credentials(db: Session, tenant_id: str) -> WhatsAppConfig | None:
    """Borra token, app secret y verify token, y desactiva el envío."""
    config = get_config(db, tenant_id)
    if config is None:
        return None
    config.access_token_enc = config.app_secret_enc = config.verify_token_enc = None
    config.enabled = False
    config.status, config.status_message, config.checked_at = ConnectionStatus.unchecked, None, None
    config.display_phone_number = config.verified_name = None
    db.commit()
    db.refresh(config)
    return config


def credentials_for(config: WhatsAppConfig | None) -> whatsapp.Credentials:
    if config is None or not config.phone_number_id or not config.access_token_enc:
        raise AppError("Primero guarda el Phone Number ID y el token de acceso.", status_code=409)
    try:
        token = crypto.decrypt(config.access_token_enc)
    except crypto.SecretError as exc:
        raise AppError(str(exc), status_code=409) from exc
    return whatsapp.Credentials(config.phone_number_id, token, settings.whatsapp_api_version, config.waba_id)


def make_client(credentials: whatsapp.Credentials) -> whatsapp.WhatsAppClient:
    """Punto único de creación del cliente (las pruebas lo reemplazan por uno con transporte simulado)."""
    return whatsapp.WhatsAppClient(credentials)


def check_connection(db: Session, tenant_id: str) -> WhatsAppConfig:
    config = get_config(db, tenant_id)
    client = make_client(credentials_for(config))
    try:
        info = client.phone_info()
        if config.waba_id:
            client.templates()
        config.status, config.status_message = ConnectionStatus.ok, None
        config.display_phone_number = info.get("display_phone_number")
        config.verified_name = info.get("verified_name")
    except whatsapp.WhatsAppError as exc:
        config.status, config.status_message = ConnectionStatus.error, exc.message
    finally:
        client.close()
    config.checked_at = utcnow()
    db.commit()
    db.refresh(config)
    return config


def send_test_message(db: Session, tenant_id: str, data: TestMessageIn) -> NotificationMessage:
    """Envía en el momento (no pasa por la cola) y queda en el historial."""
    config = get_config(db, tenant_id)
    client = make_client(credentials_for(config))
    message = NotificationMessage(
        tenant_id=tenant_id, recipient_name="Mensaje de prueba", phone=data.to, template_name=data.template_name,
        language=data.language, parameters=data.parameters, status=MessageStatus.pending, attempts=1,
    )
    try:
        message.wa_message_id = client.send_template(data.to, data.template_name, data.language, data.parameters)
        message.status, message.sent_at = MessageStatus.sent, utcnow()
    except whatsapp.WhatsAppError as exc:
        message.status, message.error = MessageStatus.failed, exc.message
    finally:
        client.close()
    db.add(message)
    db.commit()
    db.refresh(message)
    return message


def meta_templates(db: Session, tenant_id: str) -> list[dict]:
    """Plantillas registradas en Meta, con su texto y cuántos parámetros {{n}} lleva el cuerpo."""
    config = get_config(db, tenant_id)
    if config is None or not config.waba_id:
        raise AppError("Guarda el WABA ID para consultar las plantillas.", status_code=409)
    client = make_client(credentials_for(config))
    try:
        raw = client.templates()
    except whatsapp.WhatsAppError as exc:
        raise AppError(exc.message, status_code=409) from exc
    finally:
        client.close()
    result = []
    for item in raw:
        body = next((c.get("text") for c in item.get("components", []) if c.get("type") == "BODY"), None)
        params = {int(n) for n in re.findall(r"\{\{(\d+)\}\}", body or "")}
        result.append({"name": item.get("name", ""), "language": item.get("language", ""), "status": item.get("status", ""),
                       "category": item.get("category"), "body": body, "parameter_count": len(params)})
    return sorted(result, key=lambda t: (t["status"] != "APPROVED", t["name"], t["language"]))


# ── Destinatarios ─────────────────────────────────────────────────────────

def list_recipients(db: Session, tenant_id: str) -> list[Recipient]:
    return list(db.scalars(select(Recipient).where(Recipient.tenant_id == tenant_id).order_by(Recipient.name)))


def get_recipient(db: Session, tenant_id: str, recipient_id: str) -> Recipient:
    recipient = db.get(Recipient, recipient_id)
    if recipient is None or recipient.tenant_id != tenant_id:
        raise AppError("Destinatario no encontrado.", status_code=404)
    return recipient


def save_recipient(db: Session, tenant_id: str, data: RecipientIn, recipient_id: str | None = None) -> Recipient:
    recipient = get_recipient(db, tenant_id, recipient_id) if recipient_id else Recipient(tenant_id=tenant_id)
    recipient.name, recipient.phone, recipient.enabled = data.name, data.phone, data.enabled
    recipient.event_types = [event_type.value for event_type in data.event_types]
    db.add(recipient)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise AppError("Ya hay un destinatario con ese número.", status_code=409, fields={"phone": "Número ya registrado."}) from exc
    db.refresh(recipient)
    return recipient


def delete_recipient(db: Session, tenant_id: str, recipient_id: str) -> None:
    db.delete(get_recipient(db, tenant_id, recipient_id))
    db.commit()


# ── Plantillas por tipo de evento ─────────────────────────────────────────

def list_rules(db: Session, tenant_id: str) -> list[dict]:
    stored = {rule.event_type: rule for rule in db.scalars(select(NotificationRule).where(NotificationRule.tenant_id == tenant_id))}
    result = []
    for event_type in EventType:
        rule = stored.get(event_type)
        result.append({
            "event_type": event_type, "configured": rule is not None, "enabled": rule.enabled if rule else False,
            "template_name": rule.template_name if rule else None, "language": rule.language if rule else None,
            "variables": rule.variables if rule else [], "device_kinds": rule.device_kinds if rule else [],
            "suggested_variables": SUGGESTED.get(event_type, []), "updated_at": rule.updated_at if rule else None,
        })
    return result


def save_rule(db: Session, tenant_id: str, event_type: EventType, data: RuleIn) -> None:
    rule = db.scalar(select(NotificationRule).where(NotificationRule.tenant_id == tenant_id, NotificationRule.event_type == event_type))
    rule = rule or NotificationRule(tenant_id=tenant_id, event_type=event_type)
    rule.enabled, rule.template_name, rule.language = data.enabled, data.template_name, data.language
    rule.variables = data.variables
    rule.device_kinds = [kind.value for kind in data.device_kinds]
    db.add(rule)
    db.commit()


def delete_rule(db: Session, tenant_id: str, event_type: EventType) -> None:
    rule = db.scalar(select(NotificationRule).where(NotificationRule.tenant_id == tenant_id, NotificationRule.event_type == event_type))
    if rule is not None:
        db.delete(rule)
        db.commit()


# ── Historial ─────────────────────────────────────────────────────────────

def list_messages(db: Session, tenant_id: str, *, limit: int = 50, before_id: int | None = None,
                  status: MessageStatus | None = None) -> list[NotificationMessage]:
    stmt = select(NotificationMessage).where(NotificationMessage.tenant_id == tenant_id)
    if status:
        stmt = stmt.where(NotificationMessage.status == status)
    if before_id:
        stmt = stmt.where(NotificationMessage.id < before_id)
    return list(db.scalars(stmt.order_by(NotificationMessage.id.desc()).limit(limit)))


def retry_message(db: Session, tenant_id: str, message_id: int) -> NotificationMessage:
    message = db.get(NotificationMessage, message_id)
    if message is None or message.tenant_id != tenant_id:
        raise AppError("Mensaje no encontrado.", status_code=404)
    if message.status != MessageStatus.failed or message.event_id is None:
        raise AppError("Solo se pueden reintentar avisos fallidos (no mensajes de prueba).", status_code=409)
    message.status, message.next_attempt_at, message.attempts = MessageStatus.pending, utcnow(), 0
    db.commit()
    db.refresh(message)
    return message


def notifier_status(db: Session, tenant_id: str) -> dict:
    state = db.get(NotifierState, 1)
    now = utcnow()
    since = now - timedelta(hours=24)
    counts = dict(db.execute(
        select(NotificationMessage.status, func.count()).where(
            NotificationMessage.tenant_id == tenant_id, NotificationMessage.created_at >= since,
        ).group_by(NotificationMessage.status)
    ).all())
    pending = db.scalar(select(func.count()).select_from(NotificationMessage).where(
        NotificationMessage.tenant_id == tenant_id, NotificationMessage.status == MessageStatus.pending)) or 0
    last_run = as_utc(state.last_run_at) if state and state.last_run_at else None
    stale = max(NOTIFIER_STALE_SECONDS, (state.interval_seconds if state else 5) * 6)
    return {
        "running": last_run is not None and now - last_run < timedelta(seconds=stale),
        "last_run_at": last_run, "last_error": state.last_error if state else None,
        "pending": pending,
        "sent_24h": sum(counts.get(s, 0) for s in (MessageStatus.sent, MessageStatus.delivered, MessageStatus.read)),
        "failed_24h": counts.get(MessageStatus.failed, 0), "skipped_24h": counts.get(MessageStatus.skipped, 0),
    }

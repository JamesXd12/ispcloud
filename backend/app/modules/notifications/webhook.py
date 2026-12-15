"""
Webhook de WhatsApp Cloud API: Meta avisa aquí si cada mensaje fue enviado, entregado,
leído o falló. Debe estar publicado en una URL HTTPS pública (ISP_PUBLIC_BASE_URL).

- GET: verificación de la suscripción (hub.verify_token debe coincidir con el guardado).
- POST: actualizaciones de estado. Solo se aceptan con firma válida
  (X-Hub-Signature-256 = HMAC-SHA256 del cuerpo con el App Secret).
"""
import hashlib
import hmac
import json
import logging

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import PlainTextResponse, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import crypto
from app.core.db import get_db
from app.core.timeutil import utcnow
from app.modules.notifications.models import MessageStatus, NotificationMessage, WhatsAppConfig
from app.modules.notifications.service import WEBHOOK_PATH

log = logging.getLogger("isp_cloud.whatsapp")
router = APIRouter(tags=["notifications"])

# Un estado nunca retrocede (un "delivered" tardío no pisa un "read").
STATUS_RANK = {MessageStatus.pending: 0, MessageStatus.sent: 1, MessageStatus.delivered: 2, MessageStatus.read: 3}
META_STATUS = {"sent": MessageStatus.sent, "delivered": MessageStatus.delivered, "read": MessageStatus.read, "failed": MessageStatus.failed}


def _secret(config: WhatsAppConfig, field: str) -> str | None:
    value = getattr(config, field)
    if not value:
        return None
    try:
        return crypto.decrypt(value)
    except crypto.SecretError:
        return None


@router.get(WEBHOOK_PATH, response_class=PlainTextResponse, include_in_schema=False)
def verify_subscription(mode: str = Query("", alias="hub.mode"), token: str = Query("", alias="hub.verify_token"),
                        challenge: str = Query("", alias="hub.challenge"), db: Session = Depends(get_db)):
    if mode == "subscribe" and token:
        for config in db.scalars(select(WhatsAppConfig).where(WhatsAppConfig.verify_token_enc.is_not(None))):
            expected = _secret(config, "verify_token_enc")
            if expected and hmac.compare_digest(expected, token):
                return PlainTextResponse(challenge)
    return PlainTextResponse("Verificación rechazada", status_code=403)


def apply_status(db: Session, tenant_id: str, update: dict) -> bool:
    """Aplica un objeto `statuses[]` de Meta al mensaje correspondiente."""
    message = db.scalar(select(NotificationMessage).where(
        NotificationMessage.tenant_id == tenant_id, NotificationMessage.wa_message_id == update.get("id")))
    new_status = META_STATUS.get(update.get("status", ""))
    if message is None or new_status is None:
        return False
    if new_status == MessageStatus.failed:
        errors = update.get("errors") or [{}]
        first = errors[0]
        detail = (first.get("error_data") or {}).get("details") or first.get("message") or first.get("title") or "sin detalle"
        message.status = MessageStatus.failed
        message.error = f"WhatsApp no entregó el mensaje (código {first.get('code', '?')}): {detail}"[:900]
    elif STATUS_RANK.get(new_status, 0) > STATUS_RANK.get(message.status, -1):
        message.status = new_status
    message.updated_at = utcnow()
    return True


@router.post(WEBHOOK_PATH, include_in_schema=False)
async def receive(request: Request, db: Session = Depends(get_db)):
    body = await request.body()
    try:
        payload = json.loads(body)
    except ValueError:
        return Response(status_code=400)
    signature = request.headers.get("X-Hub-Signature-256", "")
    phone_ids = {
        ((change.get("value") or {}).get("metadata") or {}).get("phone_number_id")
        for entry in payload.get("entry", []) for change in entry.get("changes", [])
    } - {None}
    applied = 0
    for phone_id in phone_ids:
        config = db.scalar(select(WhatsAppConfig).where(WhatsAppConfig.phone_number_id == phone_id))
        secret = _secret(config, "app_secret_enc") if config else None
        if secret is None:
            log.warning("Webhook ignorado: no hay App Secret guardado para el número %s.", phone_id)
            continue
        expected = "sha256=" + hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected, signature):
            return Response(status_code=403)
        for entry in payload.get("entry", []):
            for change in entry.get("changes", []):
                value = change.get("value") or {}
                if (value.get("metadata") or {}).get("phone_number_id") != phone_id:
                    continue
                for update in value.get("statuses", []):
                    applied += apply_status(db, config.tenant_id, update)
    db.commit()
    return {"applied": applied}

"""
Endpoints /api/notifications/*. El envío automático lo hace app/workers/notifier.py.

Ver: cualquier usuario. Reintentar un aviso: operador. Configurar WhatsApp, destinatarios
y plantillas, probar la conexión o enviar un mensaje de prueba: administrador.
"""
from fastapi import APIRouter, Depends, Query, Request, Response
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.tenancy import get_tenant_id
from app.modules.audit import service as audit
from app.modules.auth.deps import current_user, require_role
from app.modules.auth.models import Role, User
from app.modules.events.models import EventType
from app.modules.notifications import service
from app.modules.notifications.models import MessageStatus
from app.modules.notifications.schemas import (
    MessageOut, MetaTemplateOut, NotifierStatusOut, RecipientIn, RecipientOut, RuleIn, RuleOut, TestMessageIn,
    VariableOut, WhatsAppConfigIn, WhatsAppConfigOut,
)
from app.modules.notifications.variables import EVENT_LABELS, VARIABLES

router = APIRouter(prefix="/api/notifications", tags=["notifications"])
admin = require_role(Role.admin)
operator = require_role(Role.operador)


def _log(db: Session, user: User, request: Request, action: str, summary: str, entity_id: str | None = None, details: dict | None = None):
    audit.record(db, tenant_id=user.tenant_id, action=action, summary=summary, user=user, request=request, entity_id=entity_id, details=details)


@router.get("/status", response_model=NotifierStatusOut)
def status(db: Session = Depends(get_db), tenant_id: str = Depends(get_tenant_id)):
    return service.notifier_status(db, tenant_id)


@router.get("/whatsapp", response_model=WhatsAppConfigOut)
def get_whatsapp(db: Session = Depends(get_db), tenant_id: str = Depends(get_tenant_id)):
    return service.config_out(service.get_config(db, tenant_id))


@router.put("/whatsapp", response_model=WhatsAppConfigOut)
def put_whatsapp(data: WhatsAppConfigIn, request: Request, db: Session = Depends(get_db), user: User = Depends(admin)):
    config = service.save_config(db, user.tenant_id, data)
    # Solo qué secretos se cambiaron, nunca su valor.
    secrets_changed = [name for name in ("access_token", "app_secret", "verify_token") if getattr(data, name) is not None]
    _log(db, user, request, "whatsapp.config", "Guardó la configuración de WhatsApp"
         + (" (notificaciones activadas)" if config.enabled else " (notificaciones desactivadas)"),
         details={"enabled": config.enabled, "phoneNumberId": config.phone_number_id, "secretsChanged": secrets_changed})
    return service.config_out(config)


@router.delete("/whatsapp/credentials", response_model=WhatsAppConfigOut)
def delete_credentials(request: Request, db: Session = Depends(get_db), user: User = Depends(admin)):
    config = service.clear_credentials(db, user.tenant_id)
    _log(db, user, request, "whatsapp.credentials_cleared", "Borró las credenciales de WhatsApp")
    return service.config_out(config)


@router.post("/whatsapp/check", response_model=WhatsAppConfigOut)
def check_connection(request: Request, db: Session = Depends(get_db), user: User = Depends(admin)):
    """Consulta a Meta el número configurado."""
    config = service.check_connection(db, user.tenant_id)
    _log(db, user, request, "whatsapp.check", f"Probó la conexión con WhatsApp: {'correcta' if config.status.value == 'ok' else 'con error'}")
    return service.config_out(config)


@router.post("/whatsapp/test-message", response_model=MessageOut)
def test_message(data: TestMessageIn, request: Request, db: Session = Depends(get_db), user: User = Depends(admin)):
    message = service.send_test_message(db, user.tenant_id, data)
    _log(db, user, request, "whatsapp.test_message", f"Envió un mensaje de prueba a +{message.phone} ({message.status.value})",
         entity_id=str(message.id))
    return message


@router.get("/whatsapp/templates", response_model=list[MetaTemplateOut])
def meta_templates(db: Session = Depends(get_db), tenant_id: str = Depends(get_tenant_id)):
    return service.meta_templates(db, tenant_id)


@router.get("/variables", response_model=list[VariableOut], dependencies=[Depends(current_user)])
def variables():
    return [{"name": name, "label": label} for name, label in VARIABLES.items()]


@router.get("/recipients", response_model=list[RecipientOut])
def list_recipients(db: Session = Depends(get_db), tenant_id: str = Depends(get_tenant_id)):
    return service.list_recipients(db, tenant_id)


@router.post("/recipients", response_model=RecipientOut, status_code=201)
def create_recipient(data: RecipientIn, request: Request, db: Session = Depends(get_db), user: User = Depends(admin)):
    recipient = service.save_recipient(db, user.tenant_id, data)
    _log(db, user, request, "recipient.create", f"Agregó el destinatario {recipient.name} (+{recipient.phone})", entity_id=recipient.id)
    return recipient


@router.put("/recipients/{recipient_id}", response_model=RecipientOut)
def update_recipient(recipient_id: str, data: RecipientIn, request: Request, db: Session = Depends(get_db), user: User = Depends(admin)):
    recipient = service.save_recipient(db, user.tenant_id, data, recipient_id)
    _log(db, user, request, "recipient.update", f"Modificó el destinatario {recipient.name}", entity_id=recipient.id)
    return recipient


@router.delete("/recipients/{recipient_id}", status_code=204)
def delete_recipient(recipient_id: str, request: Request, db: Session = Depends(get_db), user: User = Depends(admin)):
    name = service.get_recipient(db, user.tenant_id, recipient_id).name
    service.delete_recipient(db, user.tenant_id, recipient_id)
    _log(db, user, request, "recipient.delete", f"Eliminó el destinatario {name}", entity_id=recipient_id)
    return Response(status_code=204)


@router.get("/rules", response_model=list[RuleOut])
def list_rules(db: Session = Depends(get_db), tenant_id: str = Depends(get_tenant_id)):
    return service.list_rules(db, tenant_id)


@router.put("/rules/{event_type}", response_model=list[RuleOut])
def save_rule(event_type: EventType, data: RuleIn, request: Request, db: Session = Depends(get_db), user: User = Depends(admin)):
    service.save_rule(db, user.tenant_id, event_type, data)
    _log(db, user, request, "rule.save", f"Asignó la plantilla {data.template_name} a «{EVENT_LABELS.get(event_type, event_type.value)}»",
         entity_id=event_type.value)
    return service.list_rules(db, user.tenant_id)


@router.delete("/rules/{event_type}", response_model=list[RuleOut])
def delete_rule(event_type: EventType, request: Request, db: Session = Depends(get_db), user: User = Depends(admin)):
    service.delete_rule(db, user.tenant_id, event_type)
    _log(db, user, request, "rule.delete", f"Quitó la plantilla de «{EVENT_LABELS.get(event_type, event_type.value)}»", entity_id=event_type.value)
    return service.list_rules(db, user.tenant_id)


@router.get("/messages", response_model=list[MessageOut])
def list_messages(limit: int = Query(50, ge=1, le=200), before_id: int | None = Query(None, alias="beforeId"),
                  status: MessageStatus | None = None, db: Session = Depends(get_db), tenant_id: str = Depends(get_tenant_id)):
    return service.list_messages(db, tenant_id, limit=limit, before_id=before_id, status=status)


@router.post("/messages/{message_id}/retry", response_model=MessageOut)
def retry_message(message_id: int, request: Request, db: Session = Depends(get_db), user: User = Depends(operator)):
    message = service.retry_message(db, user.tenant_id, message_id)
    _log(db, user, request, "message.retry", f"Reintentó el aviso a {message.recipient_name} (+{message.phone})", entity_id=str(message.id))
    return message

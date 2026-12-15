"""Escritura y consulta del registro de actividad."""
from fastapi import Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.audit.models import AuditEntry


def client_ip(request: Request | None) -> str | None:
    """IP de quien hace la petición. Detrás de un proxy inverso será la del proxy."""
    return request.client.host if request is not None and request.client else None


def record(db: Session, *, tenant_id: str, action: str, summary: str, user=None, user_name: str | None = None,
           entity_id: str | None = None, details: dict | None = None, request: Request | None = None) -> None:
    """Guarda una entrada y confirma. Nunca incluyas contraseñas ni tokens en `details`."""
    db.add(AuditEntry(
        tenant_id=tenant_id, user_id=user.id if user is not None else None,
        user_name=(user.name if user is not None else user_name or "")[:254] or None,
        action=action, entity_id=entity_id, summary=summary[:300], details=details, ip=client_ip(request),
    ))
    db.commit()


def list_entries(db: Session, tenant_id: str, *, limit: int = 50, before_id: int | None = None,
                 user_id: str | None = None, action_prefix: str | None = None) -> list[AuditEntry]:
    stmt = select(AuditEntry).where(AuditEntry.tenant_id == tenant_id)
    if user_id:
        stmt = stmt.where(AuditEntry.user_id == user_id)
    if action_prefix:
        stmt = stmt.where(AuditEntry.action.startswith(action_prefix, autoescape=True))
    if before_id:
        stmt = stmt.where(AuditEntry.id < before_id)
    return list(db.scalars(stmt.order_by(AuditEntry.id.desc()).limit(limit)))

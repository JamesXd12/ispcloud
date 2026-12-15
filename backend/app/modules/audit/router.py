"""GET /api/audit: registro de actividad (solo administradores)."""
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.schemas import CamelModel, UtcDateTime
from app.modules.audit import service
from app.modules.auth.deps import require_role
from app.modules.auth.models import Role, User

router = APIRouter(prefix="/api/audit", tags=["audit"])


class AuditOut(CamelModel):
    id: int
    user_id: str | None
    user_name: str | None
    action: str
    entity_id: str | None
    summary: str
    details: dict | None
    ip: str | None
    created_at: UtcDateTime


@router.get("", response_model=list[AuditOut])
def list_audit(limit: int = Query(50, ge=1, le=200), before_id: int | None = Query(None, alias="beforeId"),
               user_id: str | None = Query(None, alias="userId"), action: str | None = Query(None, max_length=48),
               db: Session = Depends(get_db), actor: User = Depends(require_role(Role.admin))):
    """`action` filtra por prefijo: `auth.`, `device.`, `user.`…"""
    return service.list_entries(db, actor.tenant_id, limit=limit, before_id=before_id, user_id=user_id, action_prefix=action)

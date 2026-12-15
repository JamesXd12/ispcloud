"""Endpoints de sesión (/api/auth) y de usuarios (/api/users, solo administradores)."""
from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.db import get_db
from app.modules.audit import service as audit
from app.modules.auth import service
from app.modules.auth.deps import ROLE_LABELS, SESSION_COOKIE, Auth, current_auth, current_user, require_role
from app.modules.auth.models import Role, User
from app.modules.auth.schemas import LoginIn, PasswordChangeIn, PasswordResetIn, SetupOut, UserCreate, UserOut, UserUpdate

router = APIRouter(prefix="/api/auth", tags=["auth"])
users_router = APIRouter(prefix="/api/users", tags=["users"])


@router.get("/setup", response_model=SetupOut)
def setup(db: Session = Depends(get_db)):
    """Público: indica si falta crear el primer administrador (con `python -m app.cli create-admin`)."""
    return {"setup_required": service.setup_required(db)}


@router.post("/login", response_model=UserOut)
def login(data: LoginIn, request: Request, response: Response, db: Session = Depends(get_db)):
    try:
        user = service.authenticate(db, data.email, data.password)
    except service.LoginError as exc:
        audit.record(db, tenant_id=exc.user.tenant_id if exc.user else settings.default_tenant_id, action="auth.login_failed",
                     summary=f"Inicio de sesión rechazado para {data.email.strip().lower()[:120]}", user=exc.user,
                     user_name=data.email.strip().lower(), details={"reason": exc.message}, request=request)
        raise
    token = service.create_session(db, user, ip=audit.client_ip(request), user_agent=request.headers.get("user-agent"))
    response.set_cookie(SESSION_COOKIE, token, httponly=True, secure=settings.cookie_secure, samesite="lax", path="/",
                        max_age=settings.session_max_days * 86400)
    audit.record(db, tenant_id=user.tenant_id, action="auth.login", summary="Inició sesión", user=user, request=request)
    return user


@router.post("/logout", status_code=204)
def logout(request: Request, db: Session = Depends(get_db)):
    token = request.cookies.get(SESSION_COOKIE)
    resolved = service.resolve_session(db, token)
    service.end_session(db, token)
    if resolved:
        user = resolved[1]
        audit.record(db, tenant_id=user.tenant_id, action="auth.logout", summary="Cerró sesión", user=user, request=request)
    response = Response(status_code=204)
    response.delete_cookie(SESSION_COOKIE, path="/", secure=settings.cookie_secure, httponly=True, samesite="lax")
    return response


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(current_user)):
    return user


@router.post("/password", status_code=204)
def change_password(data: PasswordChangeIn, request: Request, auth: Auth = Depends(current_auth), db: Session = Depends(get_db)):
    service.change_own_password(db, auth.user, auth.session, data)
    audit.record(db, tenant_id=auth.user.tenant_id, action="auth.password_changed", summary="Cambió su contraseña",
                 user=auth.user, request=request)
    return Response(status_code=204)


# ── Usuarios ──────────────────────────────────────────────────────────────

admin_only = require_role(Role.admin)


@users_router.get("", response_model=list[UserOut])
def list_users(db: Session = Depends(get_db), actor: User = Depends(admin_only)):
    return service.list_users(db, actor.tenant_id)


@users_router.post("", response_model=UserOut, status_code=201)
def create_user(data: UserCreate, request: Request, db: Session = Depends(get_db), actor: User = Depends(admin_only)):
    user = service.create_user(db, actor.tenant_id, data)
    audit.record(db, tenant_id=actor.tenant_id, action="user.create", entity_id=user.id, user=actor, request=request,
                 summary=f"Creó el usuario {user.name} ({ROLE_LABELS[user.role]})", details={"email": user.email, "role": user.role.value})
    return user


@users_router.put("/{user_id}", response_model=UserOut)
def update_user(user_id: str, data: UserUpdate, request: Request, db: Session = Depends(get_db), actor: User = Depends(admin_only)):
    user, changes = service.update_user(db, actor.tenant_id, user_id, data, actor=actor)
    if changes:
        audit.record(db, tenant_id=actor.tenant_id, action="user.update", entity_id=user.id, user=actor, request=request,
                     summary=f"Modificó el usuario {user.name}", details=changes)
    return user


@users_router.post("/{user_id}/password", status_code=204)
def reset_password(user_id: str, data: PasswordResetIn, request: Request, db: Session = Depends(get_db), actor: User = Depends(admin_only)):
    user = service.reset_password(db, actor.tenant_id, user_id, data.password)
    audit.record(db, tenant_id=actor.tenant_id, action="user.password_reset", entity_id=user.id, user=actor, request=request,
                 summary=f"Asignó una contraseña nueva a {user.name}")
    return Response(status_code=204)

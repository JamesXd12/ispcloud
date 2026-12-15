"""
Dependencias de FastAPI para exigir sesión y rol.

    user: User = Depends(current_user)                 # cualquier usuario con sesión
    user: User = Depends(require_role(Role.operador))  # operador o administrador
"""
from dataclasses import dataclass

from fastapi import Depends, Request
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.errors import AppError
from app.modules.auth import service
from app.modules.auth.models import ROLE_LEVEL, Role, User, UserSession

SESSION_COOKIE = "isp_session"
ROLE_LABELS = {Role.lectura: "Lectura", Role.operador: "Operador", Role.admin: "Administrador"}


@dataclass
class Auth:
    user: User
    session: UserSession


def current_auth(request: Request, db: Session = Depends(get_db)) -> Auth:
    resolved = service.resolve_session(db, request.cookies.get(SESSION_COOKIE))
    if resolved is None:
        raise AppError("Tu sesión terminó. Inicia sesión de nuevo.", status_code=401)
    session, user = resolved
    return Auth(user=user, session=session)


def current_user(auth: Auth = Depends(current_auth)) -> User:
    return auth.user


def require_role(minimum: Role):
    def dependency(user: User = Depends(current_user)) -> User:
        if ROLE_LEVEL[user.role] < ROLE_LEVEL[minimum]:
            raise AppError(f"Tu rol ({ROLE_LABELS[user.role]}) no permite esta acción.", status_code=403)
        return user
    return dependency

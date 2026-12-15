"""Reglas de inicio de sesión, sesiones y gestión de usuarios."""
from datetime import datetime, timedelta

from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.errors import AppError
from app.core.timeutil import as_utc, utcnow
from app.modules.auth import security
from app.modules.auth.models import Role, User, UserSession
from app.modules.auth.schemas import PasswordChangeIn, UserCreate, UserUpdate, normalize_email

INVALID_LOGIN = "Correo o contraseña incorrectos."
# Cada cuánto se renueva una sesión en uso (evita escribir en la base en cada petición).
SESSION_TOUCH = timedelta(minutes=5)


class LoginError(AppError):
    """Inicio de sesión rechazado. `user` es el usuario si el correo existe (para el registro de actividad)."""

    def __init__(self, message: str, status_code: int, user: User | None):
        super().__init__(message, status_code=status_code)
        self.user = user


def setup_required(db: Session) -> bool:
    return db.scalar(select(func.count()).select_from(User)) == 0


def get_user_by_email(db: Session, email: str) -> User | None:
    return db.scalar(select(User).where(User.email == email.strip().lower()))


# ── Inicio de sesión ──────────────────────────────────────────────────────

def authenticate(db: Session, email: str, password: str, now: datetime | None = None) -> User:
    now = now or utcnow()
    user = get_user_by_email(db, email)
    if user is None:
        security.verify_password(password, security.DUMMY_HASH)  # mismo tiempo de respuesta
        raise LoginError(INVALID_LOGIN, 401, None)
    if user.locked_until and as_utc(user.locked_until) > now:
        minutes = max(1, round((as_utc(user.locked_until) - now).total_seconds() / 60))
        raise LoginError(f"Demasiados intentos fallidos. Vuelve a intentarlo en {minutes} min.", 429, user)
    if not security.verify_password(password, user.password_hash):
        user.failed_logins += 1
        if user.failed_logins >= settings.login_max_attempts:
            user.failed_logins, user.locked_until = 0, now + timedelta(minutes=settings.login_lock_minutes)
        db.commit()
        raise LoginError(INVALID_LOGIN, 401, user)
    if not user.active:
        raise LoginError(INVALID_LOGIN, 401, user)
    user.failed_logins, user.locked_until, user.last_login_at = 0, None, now
    db.commit()
    return user


def create_session(db: Session, user: User, *, ip: str | None, user_agent: str | None) -> str:
    """Crea la sesión y devuelve el token para la cookie (solo se guarda su hash)."""
    now = utcnow()
    db.execute(delete(UserSession).where(UserSession.user_id == user.id, UserSession.expires_at < now))
    token = security.new_session_token()
    db.add(UserSession(id=security.token_digest(token), user_id=user.id, created_at=now, last_seen_at=now,
                       expires_at=now + timedelta(hours=settings.session_idle_hours), ip=ip, user_agent=(user_agent or "")[:255] or None))
    db.commit()
    return token


def resolve_session(db: Session, token: str | None, now: datetime | None = None) -> tuple[UserSession, User] | None:
    """Sesión vigente y su usuario activo, o None. Renueva el vencimiento por inactividad."""
    if not token:
        return None
    now = now or utcnow()
    session = db.get(UserSession, security.token_digest(token))
    if session is None:
        return None
    expired = as_utc(session.expires_at) <= now or as_utc(session.created_at) + timedelta(days=settings.session_max_days) <= now
    user = db.get(User, session.user_id)
    if expired or user is None or not user.active:
        db.delete(session)
        db.commit()
        return None
    if now - as_utc(session.last_seen_at) >= SESSION_TOUCH:
        session.last_seen_at, session.expires_at = now, now + timedelta(hours=settings.session_idle_hours)
        db.commit()
    return session, user


def end_session(db: Session, token: str | None) -> None:
    if token:
        db.execute(delete(UserSession).where(UserSession.id == security.token_digest(token)))
        db.commit()


def revoke_sessions(db: Session, user_id: str, *, keep_id: str | None = None) -> None:
    stmt = delete(UserSession).where(UserSession.user_id == user_id)
    if keep_id:
        stmt = stmt.where(UserSession.id != keep_id)
    db.execute(stmt)


# ── Usuarios ──────────────────────────────────────────────────────────────

def list_users(db: Session, tenant_id: str) -> list[User]:
    return list(db.scalars(select(User).where(User.tenant_id == tenant_id).order_by(User.name)))


def get_user(db: Session, tenant_id: str, user_id: str) -> User:
    user = db.get(User, user_id)
    if user is None or user.tenant_id != tenant_id:
        raise AppError("Usuario no encontrado.", status_code=404)
    return user


def _commit_unique_email(db: Session) -> None:
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise AppError("Ya existe un usuario con ese correo.", status_code=409, fields={"email": "Correo ya registrado."}) from exc


def create_user(db: Session, tenant_id: str, data: UserCreate) -> User:
    user = User(tenant_id=tenant_id, name=data.name.strip(), email=data.email, role=data.role,
                password_hash=security.hash_password(data.password), active=True)
    db.add(user)
    _commit_unique_email(db)
    db.refresh(user)
    return user


def _other_active_admins(db: Session, tenant_id: str, user_id: str) -> int:
    return db.scalar(select(func.count()).select_from(User).where(
        User.tenant_id == tenant_id, User.role == Role.admin, User.active.is_(True), User.id != user_id)) or 0


def update_user(db: Session, tenant_id: str, user_id: str, data: UserUpdate, *, actor: User) -> tuple[User, dict]:
    """Devuelve el usuario y los cambios hechos (para el registro de actividad)."""
    user = get_user(db, tenant_id, user_id)
    if user.id == actor.id and (not data.active or data.role != user.role):
        raise AppError("No puedes desactivarte ni cambiar tu propio rol. Pídeselo a otro administrador.", status_code=409)
    losing_admin = user.role == Role.admin and user.active and (data.role != Role.admin or not data.active)
    if losing_admin and _other_active_admins(db, tenant_id, user.id) == 0:
        raise AppError("Debe quedar al menos un administrador activo.", status_code=409)
    plain = lambda value: value.value if isinstance(value, Role) else value  # noqa: E731
    changes = {field: [plain(getattr(user, field)), plain(getattr(data, field))]
               for field in ("name", "email", "role", "active") if getattr(user, field) != getattr(data, field)}
    user.name, user.email, user.role, user.active = data.name.strip(), data.email, data.role, data.active
    if not data.active:
        revoke_sessions(db, user.id)
    _commit_unique_email(db)
    db.refresh(user)
    return user, changes


def reset_password(db: Session, tenant_id: str, user_id: str, password: str) -> User:
    """Contraseña nueva puesta por un administrador: cierra todas las sesiones de ese usuario."""
    user = get_user(db, tenant_id, user_id)
    user.password_hash = security.hash_password(password)
    user.failed_logins, user.locked_until = 0, None
    revoke_sessions(db, user.id)
    db.commit()
    return user


def change_own_password(db: Session, user: User, session: UserSession, data: PasswordChangeIn) -> None:
    """Cambio por el propio usuario: exige la contraseña actual y cierra sus otras sesiones."""
    if not security.verify_password(data.current_password, user.password_hash):
        raise AppError("La contraseña actual no es correcta.", fields={"currentPassword": "No coincide."})
    if data.new_password == data.current_password:
        raise AppError("La nueva contraseña debe ser distinta.", fields={"newPassword": "Igual a la actual."})
    user.password_hash = security.hash_password(data.new_password)
    revoke_sessions(db, user.id, keep_id=session.id)
    db.commit()


def create_first_admin(db: Session, name: str, email: str, password: str) -> User:
    """Para el comando de instalación (app/cli.py)."""
    return create_user(db, settings.default_tenant_id, UserCreate(name=name, email=normalize_email(email), role=Role.admin, password=password))

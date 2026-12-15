"""Validación y JSON de autenticación y usuarios."""
import re

from pydantic import Field, field_validator

from app.core.schemas import CamelModel, UtcDateTime
from app.modules.auth.models import Role

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
PASSWORD_MIN = 10


def normalize_email(value: str) -> str:
    email = value.strip().lower()
    if not EMAIL_RE.match(email) or len(email) > 254:
        raise ValueError("Escribe un correo válido.")
    return email


def check_password(value: str) -> str:
    if len(value) < PASSWORD_MIN:
        raise ValueError(f"Usa al menos {PASSWORD_MIN} caracteres.")
    if len(value) > 128:
        raise ValueError("Usa como máximo 128 caracteres.")
    if len(set(value)) < 4:
        raise ValueError("Es demasiado fácil de adivinar.")
    return value


class LoginIn(CamelModel):
    email: str = Field(max_length=254)
    password: str = Field(max_length=128)


class UserOut(CamelModel):
    id: str
    name: str
    email: str
    role: Role
    active: bool
    last_login_at: UtcDateTime | None
    created_at: UtcDateTime


class SetupOut(CamelModel):
    setup_required: bool


class UserCreate(CamelModel):
    name: str = Field(min_length=1, max_length=120)
    email: str
    role: Role
    password: str

    _email = field_validator("email")(normalize_email)
    _password = field_validator("password")(check_password)


class UserUpdate(CamelModel):
    name: str = Field(min_length=1, max_length=120)
    email: str
    role: Role
    active: bool = True

    _email = field_validator("email")(normalize_email)


class PasswordChangeIn(CamelModel):
    current_password: str = Field(max_length=128)
    new_password: str

    _password = field_validator("new_password")(check_password)


class PasswordResetIn(CamelModel):
    password: str

    _password = field_validator("password")(check_password)

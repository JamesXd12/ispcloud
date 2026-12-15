"""Validación y forma JSON de la API de notificaciones. Los secretos solo entran; nunca salen completos."""
import re

from pydantic import Field, field_validator

from app.core.schemas import CamelModel, UtcDateTime
from app.modules.devices.models import DeviceKind
from app.modules.events.models import EventType
from app.modules.notifications.models import ConnectionStatus, MessageStatus
from app.modules.notifications.variables import VARIABLES

PHONE_HINT = "Número no válido: usa formato internacional (+593 99 123 4567) o celular ecuatoriano (099 123 4567)."


def normalize_phone(raw: str) -> str:
    """Devuelve el número internacional sin "+". Los celulares ecuatorianos locales se completan con 593."""
    text = raw.strip()
    digits = re.sub(r"\D", "", text)
    if not text.startswith("+") and not text.startswith("00"):
        if len(digits) == 10 and digits.startswith("09"):
            digits = "593" + digits[1:]
        elif len(digits) == 9 and digits.startswith("9"):
            digits = "593" + digits
    elif text.startswith("00"):
        digits = digits[2:]
    if not 8 <= len(digits) <= 15 or digits.startswith("0"):
        raise ValueError(PHONE_HINT)
    return digits


def _blank_to_none(value):
    if isinstance(value, str):
        value = value.strip()
        return value or None
    return value


class WhatsAppConfigIn(CamelModel):
    enabled: bool = False
    phone_number_id: str | None = None
    waba_id: str | None = None
    app_id: str | None = None
    # Vacío o ausente = conservar el valor guardado.
    access_token: str | None = None
    app_secret: str | None = None
    verify_token: str | None = None
    cooldown_minutes: int = Field(15, ge=0, le=1440)
    notify_maintenance: bool = False

    @field_validator("phone_number_id", "waba_id", "app_id", "access_token", "app_secret", "verify_token", mode="before")
    @classmethod
    def strip_blank(cls, value):
        return _blank_to_none(value)

    @field_validator("phone_number_id", "waba_id", "app_id")
    @classmethod
    def numeric_id(cls, value: str | None):
        if value is not None and not re.fullmatch(r"\d{5,32}", value):
            raise ValueError("Debe ser el identificador numérico que muestra Meta.")
        return value

    @field_validator("access_token")
    @classmethod
    def token_shape(cls, value: str | None):
        if value is not None and (len(value) < 20 or re.search(r"\s", value)):
            raise ValueError("El token de acceso no tiene el formato esperado (texto largo sin espacios).")
        return value

    @field_validator("app_secret")
    @classmethod
    def secret_shape(cls, value: str | None):
        if value is not None and not re.fullmatch(r"[A-Za-z0-9]{16,128}", value):
            raise ValueError("El App Secret debe ser el texto que muestra Meta en Configuración básica de la app.")
        return value

    @field_validator("verify_token")
    @classmethod
    def verify_shape(cls, value: str | None):
        if value is not None and not re.fullmatch(r"[A-Za-z0-9_\-.~]{8,128}", value):
            raise ValueError("Usa entre 8 y 128 letras, números o - _ . ~ (sin espacios).")
        return value


class WhatsAppConfigOut(CamelModel):
    enabled: bool
    phone_number_id: str | None
    waba_id: str | None
    app_id: str | None
    api_version: str
    has_access_token: bool
    access_token_hint: str | None
    has_app_secret: bool
    has_verify_token: bool
    verify_token_hint: str | None
    webhook_path: str
    webhook_url: str | None
    cooldown_minutes: int
    notify_maintenance: bool
    status: ConnectionStatus
    status_message: str | None
    checked_at: UtcDateTime | None
    display_phone_number: str | None
    verified_name: str | None
    secret_key_source: str


class TestMessageIn(CamelModel):
    to: str
    template_name: str = Field("hello_world", pattern=r"^[a-z0-9_]{1,512}$")
    language: str = Field("en_US", pattern=r"^[a-z]{2,3}(_[A-Z]{2})?$")
    parameters: list[str] = Field(default_factory=list, max_length=10)

    @field_validator("to")
    @classmethod
    def phone(cls, value: str) -> str:
        return normalize_phone(value)


class RecipientIn(CamelModel):
    name: str = Field(min_length=1, max_length=120)
    phone: str
    enabled: bool = True
    event_types: list[EventType] = Field(min_length=1)

    @field_validator("name", mode="before")
    @classmethod
    def strip_name(cls, value):
        return value.strip() if isinstance(value, str) else value

    @field_validator("phone")
    @classmethod
    def phone(cls, value: str) -> str:
        return normalize_phone(value)

    @field_validator("event_types")
    @classmethod
    def unique_types(cls, value: list[EventType]) -> list[EventType]:
        return list(dict.fromkeys(value))


class RecipientOut(CamelModel):
    id: str
    name: str
    phone: str
    enabled: bool
    event_types: list[EventType]
    created_at: UtcDateTime


class RuleIn(CamelModel):
    enabled: bool = True
    template_name: str = Field(pattern=r"^[a-z0-9_]{1,512}$")
    language: str = Field(pattern=r"^[a-z]{2,3}(_[A-Z]{2})?$")
    variables: list[str] = Field(default_factory=list, max_length=10)
    device_kinds: list[DeviceKind] = Field(default_factory=list)

    @field_validator("template_name", "language", mode="before")
    @classmethod
    def strip(cls, value):
        return value.strip() if isinstance(value, str) else value

    @field_validator("variables")
    @classmethod
    def known_variables(cls, value: list[str]) -> list[str]:
        unknown = [name for name in value if name not in VARIABLES]
        if unknown:
            raise ValueError(f"Variable desconocida: {', '.join(unknown)}.")
        return value


class RuleOut(CamelModel):
    event_type: EventType
    configured: bool
    enabled: bool
    template_name: str | None
    language: str | None
    variables: list[str]
    device_kinds: list[str]
    suggested_variables: list[str]
    updated_at: UtcDateTime | None


class MessageOut(CamelModel):
    id: int
    event_id: int | None
    event_type: str | None
    device_id: str | None
    recipient_name: str
    phone: str
    template_name: str
    language: str
    parameters: list[str]
    status: MessageStatus
    attempts: int
    next_attempt_at: UtcDateTime | None
    error: str | None
    created_at: UtcDateTime
    sent_at: UtcDateTime | None
    updated_at: UtcDateTime


class MetaTemplateOut(CamelModel):
    name: str
    language: str
    status: str
    category: str | None
    body: str | None
    parameter_count: int


class NotifierStatusOut(CamelModel):
    running: bool
    last_run_at: UtcDateTime | None
    last_error: str | None
    pending: int
    sent_24h: int = Field(alias="sent24h")
    failed_24h: int = Field(alias="failed24h")
    skipped_24h: int = Field(alias="skipped24h")


class VariableOut(CamelModel):
    name: str
    label: str

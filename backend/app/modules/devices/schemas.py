"""Esquemas de entrada/salida de la API de dispositivos (JSON en camelCase)."""
import ipaddress
import re
from pydantic import Field, field_validator, model_validator

from app.core.schemas import CamelModel, UtcDateTime
from app.modules.devices.models import DeviceKind, DeviceStatus

MAC_DIGITS = re.compile(r"^[0-9A-Fa-f]{12}$")


def _blank_to_none(value):
    if isinstance(value, str):
        value = value.strip()
        return value or None
    return value


class DeviceFields(CamelModel):
    """Campos editables comunes a creación y edición, con su validación."""
    kind: DeviceKind
    name: str = Field(min_length=1, max_length=120)
    brand: str | None = Field(default=None, max_length=80)
    model: str | None = Field(default=None, max_length=80)
    ip_address: str | None = None
    mac_address: str | None = None
    serial_number: str | None = Field(default=None, max_length=80)
    location: str | None = Field(default=None, max_length=160)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    description: str | None = Field(default=None, max_length=2000)
    status: DeviceStatus = DeviceStatus.activo
    monitoring_enabled: bool = True
    parent_id: str | None = None

    @field_validator("name", "brand", "model", "serial_number", "location", "description", "parent_id", "ip_address", "mac_address", mode="before")
    @classmethod
    def strip_blank(cls, value):
        return _blank_to_none(value)

    @field_validator("name")
    @classmethod
    def name_required(cls, value):
        if not value:
            raise ValueError("El nombre es obligatorio.")
        return value

    @field_validator("ip_address")
    @classmethod
    def valid_ip(cls, value):
        if value is None:
            return None
        try:
            return str(ipaddress.ip_address(value))
        except ValueError as exc:
            raise ValueError("Dirección IP no válida.") from exc

    @field_validator("mac_address")
    @classmethod
    def normalize_mac(cls, value):
        """Acepta AA:BB:CC:DD:EE:FF, AA-BB-…, AABB.CCDD.EEFF o sin separadores; guarda AA:BB:CC:DD:EE:FF."""
        if value is None:
            return None
        digits = re.sub(r"[:\-.\s]", "", value)
        if not MAC_DIGITS.match(digits):
            raise ValueError("Dirección MAC no válida.")
        digits = digits.upper()
        return ":".join(digits[i:i + 2] for i in range(0, 12, 2))

    @model_validator(mode="after")
    def coordinates_together(self):
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("Indica latitud y longitud juntas, o ninguna.")
        return self


class DeviceCreate(DeviceFields):
    pass


class DeviceUpdate(DeviceFields):
    """Edición completa (PUT): el formulario envía siempre todos los campos."""


class DeviceOut(DeviceFields):
    id: str
    created_at: UtcDateTime
    updated_at: UtcDateTime

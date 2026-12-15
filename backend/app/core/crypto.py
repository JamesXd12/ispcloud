"""
Cifrado de credenciales guardadas en la base (tokens de WhatsApp, etc.).

Usa Fernet (AES-128-CBC + HMAC-SHA256). La clave sale de ISP_SECRET_KEY; si no
está definida (solo desarrollo), se genera una vez en backend/.secret_key, que
está fuera del repositorio. Sin la clave, los valores guardados no se pueden leer.
"""
from functools import lru_cache

from cryptography.fernet import Fernet, InvalidToken

from app.core.config import BACKEND_DIR, settings

KEY_FILE = BACKEND_DIR / ".secret_key"


class SecretError(Exception):
    """El valor cifrado no se puede leer (clave distinta o dato dañado)."""


def key_source() -> str:
    return "env" if settings.secret_key else "file"


@lru_cache
def _fernet() -> Fernet:
    key = settings.secret_key
    if not key:
        if KEY_FILE.exists():
            key = KEY_FILE.read_text(encoding="ascii").strip()
        else:
            key = Fernet.generate_key().decode("ascii")
            KEY_FILE.write_text(key, encoding="ascii")
    try:
        return Fernet(key.encode("ascii"))
    except ValueError as exc:
        raise SecretError("ISP_SECRET_KEY no es una clave Fernet válida (32 bytes en base64 URL).") from exc


def encrypt(value: str) -> str:
    return _fernet().encrypt(value.encode("utf-8")).decode("ascii")


def decrypt(value: str) -> str:
    try:
        return _fernet().decrypt(value.encode("ascii")).decode("utf-8")
    except InvalidToken as exc:
        raise SecretError("No se pudo descifrar una credencial guardada: la clave ISP_SECRET_KEY cambió. Vuelve a ingresarla.") from exc


def mask(value: str) -> str:
    """Solo los últimos 4 caracteres: suficiente para reconocer cuál se guardó."""
    return f"••••{value[-4:]}" if len(value) > 8 else "••••"

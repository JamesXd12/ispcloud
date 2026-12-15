"""Fechas siempre en UTC. SQLite devuelve fechas sin zona: `as_utc` las normaliza al leerlas."""
from datetime import datetime, timezone


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def as_utc(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


def to_iso(value: datetime) -> str:
    """ISO 8601 en UTC terminado en Z, p. ej. 2026-12-14T21:53:00.123456Z."""
    return as_utc(value).isoformat().replace("+00:00", "Z")

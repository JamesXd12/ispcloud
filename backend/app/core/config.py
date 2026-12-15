"""Configuración leída de variables de entorno con prefijo ISP_ (o de backend/.env)."""
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="ISP_", env_file=BACKEND_DIR / ".env", extra="ignore")

    # SQLite en desarrollo; en producción, p. ej. postgresql+psycopg://usuario:clave@host/isp_cloud
    database_url: str = f"sqlite:///{(BACKEND_DIR / 'isp_cloud.db').as_posix()}"
    # Orígenes del frontend permitidos (separados por comas).
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    # Tenant de los usuarios nuevos y de los procesos de monitoreo y notificación (hoy hay uno solo).
    default_tenant_id: str = "default"

    # ── Sesiones ──
    # True en producción (HTTPS): la cookie de sesión solo viaja cifrada.
    cookie_secure: bool = False
    # La sesión se cierra tras estas horas sin actividad, y siempre a los días indicados.
    session_idle_hours: int = 12
    session_max_days: int = 7
    # Intentos fallidos seguidos antes de bloquear el usuario, y minutos de bloqueo.
    login_max_attempts: int = 5
    login_lock_minutes: int = 15

    # ── Motor de monitoreo (app/workers/monitor.py) ──
    monitor_interval_seconds: int = 30
    ping_count: int = 4
    ping_timeout_ms: int = 1000
    max_parallel_pings: int = 50
    # Fallos seguidos (100 % de pérdida) para declarar un equipo caído, y éxitos seguidos para darlo por recuperado.
    failures_to_down: int = 3
    successes_to_up: int = 2
    # Rendimiento degradado: latencia media o pérdida por encima de estos valores en chequeos seguidos.
    latency_warn_ms: float = 150.0
    loss_warn_pct: float = 20.0
    degraded_checks: int = 2
    # Días que se conservan las mediciones individuales.
    probe_retention_days: int = 30

    # ── Credenciales y notificaciones (app/workers/notifier.py) ──
    # Clave Fernet para cifrar tokens guardados. Obligatoria en producción; en desarrollo,
    # si falta, se genera una en backend/.secret_key (fuera del repositorio).
    secret_key: str | None = None
    # URL pública HTTPS de la API, para mostrar la dirección del webhook de WhatsApp.
    public_base_url: str | None = None
    # Zona horaria de las fechas que van en los mensajes.
    timezone: str = "America/Guayaquil"
    whatsapp_api_version: str = "v23.0"
    notifier_interval_seconds: int = 5
    # Eventos más viejos que esto no se envían (p. ej. si el notificador estuvo detenido).
    notify_max_event_age_minutes: int = 30

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


settings = Settings()

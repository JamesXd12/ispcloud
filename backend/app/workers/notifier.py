"""
Proceso notificador: convierte eventos en mensajes de WhatsApp y los envía.

Ejecutar desde backend/ (junto al monitor, no hace falta que sea la misma máquina,
pero sí la misma base de datos y salida a internet hacia graph.facebook.com):
    .venv\\Scripts\\python -m app.workers.notifier          (continuo)
    .venv\\Scripts\\python -m app.workers.notifier --once   (una pasada)
"""
import argparse
import logging
import time

from app.core.config import settings
from app.core.db import SessionLocal
from app.core.timeutil import utcnow
from app.modules.notifications.dispatch import get_state, run_once

log = logging.getLogger("isp_cloud.notifier")


def _beat(started_at, error: str | None) -> None:
    with SessionLocal() as db:
        state = get_state(db)
        state.started_at = started_at
        state.last_run_at = utcnow()
        state.interval_seconds = settings.notifier_interval_seconds
        state.last_error = error
        db.commit()


def main(once: bool = False) -> None:
    started_at = utcnow()
    interval = settings.notifier_interval_seconds
    log.info("Notificador iniciado: revisa eventos cada %ss.", interval)
    while True:
        error = None
        try:
            with SessionLocal() as db:
                report = run_once(db)
            if report.planned or report.sent or report.failed or report.skipped or report.retried:
                log.info("Avisos: %s en cola, %s enviados, %s reintentos, %s fallidos, %s omitidos.",
                         report.planned, report.sent, report.retried, report.failed, report.skipped)
        except Exception as exc:  # una pasada fallida no detiene el proceso
            error = f"{type(exc).__name__}: {exc}"[:500]
            log.exception("Error en el notificador")
        try:
            _beat(started_at, error)
        except Exception:
            log.exception("No se pudo registrar el latido del notificador")
        if once:
            return
        time.sleep(interval)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Notificador de ISP Cloud (WhatsApp)")
    parser.add_argument("--once", action="store_true", help="Una sola pasada y termina")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    try:
        main(once=args.once)
    except KeyboardInterrupt:
        log.info("Notificador detenido.")

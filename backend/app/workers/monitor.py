"""
Proceso de monitoreo, independiente de la API y del navegador.

Ejecutar desde backend/:
    .venv\\Scripts\\python -m app.workers.monitor            (continuo)
    .venv\\Scripts\\python -m app.workers.monitor --once     (un solo ciclo, para probar)

Debe correr en una máquina que alcance las IP de los equipos (normalmente dentro
de la red del ISP). Escribe en la misma base de datos que la API.
"""
import argparse
import asyncio
import logging
import time
from datetime import timedelta

from app.core.config import settings
from app.core.db import SessionLocal
from app.core.timeutil import utcnow
from app.modules.events.models import EventType
from app.modules.events.service import record_event
from app.modules.monitoring.engine import Thresholds, purge_old_probes, run_cycle, write_heartbeat
from app.modules.monitoring.prober import SystemPingProber

log = logging.getLogger("isp_cloud.monitor")


async def main(once: bool = False) -> None:
    prober = SystemPingProber(settings.ping_count, settings.ping_timeout_ms)
    thresholds = Thresholds.from_settings()
    interval = settings.monitor_interval_seconds
    started_at = utcnow()
    last_purge = started_at - timedelta(days=1)
    log.info("Monitor iniciado: cada %ss, %s pings por equipo (%s).", interval, settings.ping_count, prober.method)

    while True:
        cycle_start = time.monotonic()
        report, error = None, None
        try:
            report = await run_cycle(SessionLocal, prober, thresholds, settings.max_parallel_pings)
            log.info("Ciclo: %s equipos en %s ms.", report.checked, report.duration_ms)
        except Exception as exc:  # el monitor no debe detenerse por un error de un ciclo
            error = f"{type(exc).__name__}: {exc}"[:500]
            log.exception("Error en el ciclo de monitoreo")

        try:
            with SessionLocal() as db:
                if write_heartbeat(db, started_at=started_at, report=report, interval=interval, method=prober.method, error=error):
                    record_event(db, settings.default_tenant_id, EventType.monitor_error,
                                 "El servicio de monitoreo tuvo un error y no pudo completar el chequeo.", details={"error": error})
                    db.commit()
                if utcnow() - last_purge > timedelta(hours=1):
                    purge_old_probes(db, settings.probe_retention_days)
                    last_purge = utcnow()
        except Exception:
            log.exception("No se pudo registrar el latido del monitor")

        if once:
            return
        await asyncio.sleep(max(1.0, interval - (time.monotonic() - cycle_start)))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Motor de monitoreo de ISP Cloud")
    parser.add_argument("--once", action="store_true", help="Ejecuta un solo ciclo y termina")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    try:
        asyncio.run(main(once=args.once))
    except KeyboardInterrupt:
        log.info("Monitor detenido.")

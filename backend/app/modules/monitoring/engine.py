"""
Motor de monitoreo: máquina de estados por equipo y ciclo de chequeo.

Reglas (configurables en `core/config.py`):
- Un equipo pasa a **fuera de línea** tras `failures_to_down` chequeos seguidos sin
  ninguna respuesta. La caída se fecha en el primer chequeo fallido.
- Vuelve a **en línea** tras `successes_to_up` chequeos seguidos con respuesta
  (evita alertas por un solo paquete suelto).
- Está **degradado** si responde con latencia media ≥ `latency_warn_ms` o pérdida
  ≥ `loss_warn_pct` durante `degraded_checks` chequeos seguidos.
- Cada transición genera un evento; cada caída abre un incidente que se cierra al recuperarse.
"""
import asyncio
import time
from dataclasses import dataclass
from datetime import datetime, timedelta

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.timeutil import as_utc, utcnow
from app.modules.devices.models import Device, DeviceStatus
from app.modules.events.models import EventType
from app.modules.events.service import record_event
from app.modules.monitoring.models import DeviceState, Incident, LinkState, MonitorHeartbeat, ProbeResult
from app.modules.monitoring.prober import ProbeOutcome, Prober


@dataclass(frozen=True)
class Thresholds:
    failures_to_down: int = 3
    successes_to_up: int = 2
    latency_warn_ms: float = 150.0
    loss_warn_pct: float = 20.0
    degraded_checks: int = 2

    @classmethod
    def from_settings(cls) -> "Thresholds":
        return cls(settings.failures_to_down, settings.successes_to_up, settings.latency_warn_ms,
                   settings.loss_warn_pct, settings.degraded_checks)


def format_duration(seconds: float) -> str:
    """12 s · 4 min · 1 h 5 min · 2 d 3 h"""
    seconds = int(max(0, seconds))
    days, rest = divmod(seconds, 86400)
    hours, rest = divmod(rest, 3600)
    minutes, secs = divmod(rest, 60)
    if days:
        return f"{days} d {hours} h" if hours else f"{days} d"
    if hours:
        return f"{hours} h {minutes} min" if minutes else f"{hours} h"
    if minutes:
        return f"{minutes} min"
    return f"{secs} s"


def eligible_devices(db: Session) -> list[Device]:
    """Equipos que el motor debe chequear (de todos los tenants): con IP, monitoreo activado y no inactivos."""
    return list(db.scalars(select(Device).where(
        Device.monitoring_enabled.is_(True), Device.ip_address.is_not(None), Device.status != DeviceStatus.inactivo,
    )))


def _open_incident(db: Session, device_id: str) -> Incident | None:
    return db.scalar(select(Incident).where(Incident.device_id == device_id, Incident.ended_at.is_(None)))


def _base_details(device: Device) -> dict:
    return {"ip": device.ip_address, "kind": device.kind.value, "location": device.location,
            "maintenance": device.status == DeviceStatus.mantenimiento}


def _set_state(state: DeviceState, new_state: LinkState, since: datetime) -> None:
    state.state = new_state
    state.state_since = since


def apply_outcome(db: Session, device: Device, outcome: ProbeOutcome, now: datetime, th: Thresholds) -> DeviceState:
    """Guarda la medición y aplica la máquina de estados. No confirma la sesión."""
    state = db.get(DeviceState, device.id)
    if state is None:
        state = DeviceState(device_id=device.id, tenant_id=device.tenant_id, state=LinkState.unknown, state_since=now,
                            consecutive_failures=0, consecutive_successes=0, consecutive_degraded=0, checked_ip=device.ip_address)
        db.add(state)
    elif state.checked_ip != device.ip_address:
        # Cambió la IP: lo medido antes ya no aplica.
        _close_incident(db, device.id, now, "ip_changed")
        state.state, state.state_since, state.up_since, state.failing_since = LinkState.unknown, now, None, None
        state.consecutive_failures = state.consecutive_successes = state.consecutive_degraded = 0
        state.checked_ip = device.ip_address

    db.add(ProbeResult(tenant_id=device.tenant_id, device_id=device.id, checked_at=now, sent=outcome.sent,
                       received=outcome.received, loss_pct=outcome.loss_pct, rtt_min_ms=outcome.rtt_min,
                       rtt_avg_ms=outcome.rtt_avg, rtt_max_ms=outcome.rtt_max, error=outcome.error))
    state.last_check_at = now
    state.last_rtt_avg_ms = outcome.rtt_avg
    state.last_loss_pct = outcome.loss_pct

    if not outcome.reachable:
        _on_failure(db, device, state, outcome, now, th)
    else:
        _on_success(db, device, state, outcome, now, th)
    return state


def _on_failure(db: Session, device: Device, state: DeviceState, outcome: ProbeOutcome, now: datetime, th: Thresholds) -> None:
    state.consecutive_failures += 1
    state.consecutive_successes = 0
    state.consecutive_degraded = 0
    state.failing_since = as_utc(state.failing_since) or now
    if state.state != LinkState.offline and state.consecutive_failures >= th.failures_to_down:
        started = as_utc(state.failing_since)
        _set_state(state, LinkState.offline, started)
        state.up_since = None
        db.add(Incident(tenant_id=device.tenant_id, device_id=device.id, started_at=started))
        record_event(db, device.tenant_id, EventType.device_down,
                     f"{device.name} ({device.ip_address}) no responde.", device=device, at=now,
                     details={**_base_details(device), "failedChecks": state.consecutive_failures,
                              "since": started.isoformat(), "error": outcome.error})


def _degradation_reasons(outcome: ProbeOutcome, th: Thresholds) -> list[str]:
    reasons = []
    if outcome.loss_pct >= th.loss_warn_pct:
        reasons.append("loss")
    if outcome.rtt_avg is not None and outcome.rtt_avg >= th.latency_warn_ms:
        reasons.append("latency")
    return reasons


def _on_success(db: Session, device: Device, state: DeviceState, outcome: ProbeOutcome, now: datetime, th: Thresholds) -> None:
    state.consecutive_successes += 1
    state.consecutive_failures = 0
    reasons = _degradation_reasons(outcome, th)
    state.consecutive_degraded = state.consecutive_degraded + 1 if reasons else 0
    quality = LinkState.degraded if reasons and state.consecutive_degraded >= th.degraded_checks else LinkState.online
    metrics = {"latencyMs": outcome.rtt_avg, "lossPct": outcome.loss_pct}

    if state.state == LinkState.offline:
        if state.consecutive_successes < th.successes_to_up:
            return  # todavía sin confirmar la recuperación
        incident = _close_incident(db, device.id, now, "recovered")
        downtime = (now - as_utc(incident.started_at)).total_seconds() if incident else None
        _set_state(state, quality, now)
        state.up_since, state.failing_since = now, None
        text = f"{device.name} ({device.ip_address}) volvió a responder"
        record_event(db, device.tenant_id, EventType.device_up, f"{text} tras {format_duration(downtime)} fuera de línea." if downtime is not None else f"{text}.",
                     device=device, at=now, details={**_base_details(device), **metrics, "downtimeSeconds": downtime})
        return

    state.failing_since = None
    if state.state == LinkState.unknown:
        _set_state(state, quality, now)
        state.up_since = now
        if quality == LinkState.degraded:
            _degradation_event(db, device, reasons, outcome, now, th, metrics)
    elif state.state == LinkState.online and quality == LinkState.degraded:
        _set_state(state, LinkState.degraded, now)
        _degradation_event(db, device, reasons, outcome, now, th, metrics)
    elif state.state == LinkState.degraded and quality == LinkState.online:
        _set_state(state, LinkState.online, now)
        record_event(db, device.tenant_id, EventType.performance_recovered,
                     f"{device.name} ({device.ip_address}) recuperó su rendimiento normal.", device=device, at=now,
                     details={**_base_details(device), **metrics})


def _degradation_event(db, device, reasons, outcome, now, th, metrics) -> None:
    if "loss" in reasons:
        type_, text = EventType.packet_loss, f"pérdida de paquetes del {outcome.loss_pct:g} %"
    else:
        type_, text = EventType.high_latency, f"latencia elevada ({outcome.rtt_avg:g} ms)"
    record_event(db, device.tenant_id, type_, f"{device.name} ({device.ip_address}) con {text}.", device=device, at=now,
                 details={**_base_details(device), **metrics, "reasons": reasons,
                          "latencyWarnMs": th.latency_warn_ms, "lossWarnPct": th.loss_warn_pct})


def _close_incident(db: Session, device_id: str, now: datetime, resolution: str) -> Incident | None:
    incident = _open_incident(db, device_id)
    if incident:
        incident.ended_at = now
        incident.resolution = resolution
    return incident


def release_unmonitored(db: Session, monitored_ids: set[str], now: datetime) -> int:
    """Quita el estado de los equipos que dejaron de monitorearse y cierra sus caídas abiertas."""
    released = 0
    for state in db.scalars(select(DeviceState)):
        if state.device_id not in monitored_ids:
            _close_incident(db, state.device_id, now, "monitoring_stopped")
            db.delete(state)
            released += 1
    return released


@dataclass
class CycleReport:
    checked: int
    duration_ms: int


async def run_cycle(session_factory, prober: Prober, th: Thresholds, max_parallel: int) -> CycleReport:
    """Un ciclo completo: chequea en paralelo todos los equipos elegibles y guarda los resultados."""
    started = time.monotonic()
    with session_factory() as db:
        targets = [(device.id, device.ip_address) for device in eligible_devices(db)]

    semaphore = asyncio.Semaphore(max_parallel)

    async def check(ip: str) -> ProbeOutcome:
        async with semaphore:
            return await prober.probe(ip)

    outcomes = await asyncio.gather(*(check(ip) for _, ip in targets))
    now = utcnow()
    with session_factory() as db:
        devices = {device.id: device for device in eligible_devices(db)}
        for (device_id, ip), outcome in zip(targets, outcomes):
            device = devices.get(device_id)
            if device is not None and device.ip_address == ip:  # se ignora si lo editaron durante el ciclo
                apply_outcome(db, device, outcome, now, th)
        release_unmonitored(db, set(devices), now)
        db.commit()
    return CycleReport(checked=len(targets), duration_ms=int((time.monotonic() - started) * 1000))


def write_heartbeat(db: Session, *, started_at: datetime, report: CycleReport | None, interval: int, method: str,
                    error: str | None) -> bool:
    """Actualiza el latido. Devuelve True si el error es nuevo (para registrar un solo evento por racha)."""
    heartbeat = db.get(MonitorHeartbeat, 1)
    now = utcnow()
    if heartbeat is None:
        heartbeat = MonitorHeartbeat(id=1, started_at=started_at, last_cycle_at=now, cycle_duration_ms=0,
                                     devices_checked=0, interval_seconds=interval, probe_method=method)
        db.add(heartbeat)
    new_error = error is not None and heartbeat.last_error is None
    heartbeat.started_at = started_at
    heartbeat.last_cycle_at = now
    heartbeat.interval_seconds = interval
    heartbeat.probe_method = method
    heartbeat.last_error = error
    if report:
        heartbeat.cycle_duration_ms = report.duration_ms
        heartbeat.devices_checked = report.checked
    db.commit()
    return new_error


def purge_old_probes(db: Session, retention_days: int) -> None:
    cutoff = utcnow() - timedelta(days=retention_days)
    db.execute(delete(ProbeResult).where(ProbeResult.checked_at < cutoff))
    db.commit()

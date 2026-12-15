"""Consultas de lectura del monitoreo para la API (resumen, estados, métricas por equipo)."""
from datetime import datetime, timedelta

from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.timeutil import as_utc, utcnow
from app.modules.devices.models import Device, DeviceStatus
from app.modules.events.service import list_events
from app.modules.monitoring.models import DeviceState, Incident, LinkState, MonitorHeartbeat, ProbeResult

# El monitor se considera detenido si no completa un ciclo en este múltiplo de su intervalo.
STALE_FACTOR = 3


def monitor_status(db: Session) -> dict:
    heartbeat = db.get(MonitorHeartbeat, 1)
    if heartbeat is None:
        return {"running": False, "last_cycle_at": None, "started_at": None, "interval_seconds": None,
                "devices_checked": 0, "cycle_duration_ms": None, "probe_method": None, "last_error": None}
    last = as_utc(heartbeat.last_cycle_at)
    max_age = max(heartbeat.interval_seconds * STALE_FACTOR, 90)
    return {
        "running": utcnow() - last < timedelta(seconds=max_age),
        "last_cycle_at": last, "started_at": as_utc(heartbeat.started_at), "interval_seconds": heartbeat.interval_seconds,
        "devices_checked": heartbeat.devices_checked, "cycle_duration_ms": heartbeat.cycle_duration_ms,
        "probe_method": heartbeat.probe_method, "last_error": heartbeat.last_error,
    }


def _monitored_devices(db: Session, tenant_id: str) -> list[Device]:
    return list(db.scalars(select(Device).where(
        Device.tenant_id == tenant_id, Device.monitoring_enabled.is_(True), Device.ip_address.is_not(None),
        Device.status != DeviceStatus.inactivo,
    )))


def availability(db: Session, device_ids: list[str], since: datetime) -> float | None:
    """Porcentaje de chequeos con respuesta en el periodo (None si no hubo chequeos)."""
    if not device_ids:
        return None
    total, answered = db.execute(select(
        func.count(ProbeResult.id), func.sum(case((ProbeResult.received > 0, 1), else_=0)),
    ).where(ProbeResult.device_id.in_(device_ids), ProbeResult.checked_at >= since)).one()
    return round(answered * 100 / total, 2) if total else None


def _state_dict(state: DeviceState | None) -> dict:
    if state is None:
        return {"state": LinkState.unknown, "since": None, "up_since": None, "last_check_at": None, "latency_ms": None, "loss_pct": None}
    return {"state": state.state, "since": as_utc(state.state_since), "up_since": as_utc(state.up_since),
            "last_check_at": as_utc(state.last_check_at), "latency_ms": state.last_rtt_avg_ms, "loss_pct": state.last_loss_pct}


def device_states(db: Session, tenant_id: str) -> list[dict]:
    states = {state.device_id: state for state in db.scalars(select(DeviceState).where(DeviceState.tenant_id == tenant_id))}
    return [{"device_id": device.id, **_state_dict(states.get(device.id))} for device in _monitored_devices(db, tenant_id)]


def overview(db: Session, tenant_id: str) -> dict:
    devices = _monitored_devices(db, tenant_id)
    states = {state.device_id: state for state in db.scalars(select(DeviceState).where(DeviceState.tenant_id == tenant_id))}
    counts = {key: 0 for key in LinkState}
    alerts = []
    for device in devices:
        state = states.get(device.id)
        current = state.state if state else LinkState.unknown
        counts[current] += 1
        if current in (LinkState.offline, LinkState.degraded):
            alerts.append({"device_id": device.id, "name": device.name, "kind": device.kind, "ip_address": device.ip_address,
                           "location": device.location, "maintenance": device.status == DeviceStatus.mantenimiento,
                           **_state_dict(state)})
    alerts.sort(key=lambda item: (item["state"] != LinkState.offline, item["since"] or utcnow()))
    monitored_ids = {device.id for device in devices}
    responding = [state for device_id, state in states.items()
                  if device_id in monitored_ids and state.state in (LinkState.online, LinkState.degraded)]
    latencies = [state.last_rtt_avg_ms for state in responding if state.last_rtt_avg_ms is not None]
    losses = [state.last_loss_pct for state in responding if state.last_loss_pct is not None]
    known = len(devices) - counts[LinkState.unknown]
    overall = ("unknown" if known == 0 else "critical" if counts[LinkState.offline]
               else "warning" if counts[LinkState.degraded] else "ok")
    return {
        "overall": overall,
        "monitored": len(devices),
        "online": counts[LinkState.online], "degraded": counts[LinkState.degraded],
        "offline": counts[LinkState.offline], "unknown": counts[LinkState.unknown],
        "availability_24h": availability(db, [device.id for device in devices], utcnow() - timedelta(hours=24)),
        "avg_latency_ms": round(sum(latencies) / len(latencies), 1) if latencies else None,
        "avg_loss_pct": round(sum(losses) / len(losses), 1) if losses else None,
        "alerts": alerts,
        "recent_events": list_events(db, tenant_id, limit=8),
    }


def _downsample(points: list[ProbeResult], max_points: int) -> list[dict]:
    """Agrupa mediciones consecutivas para no enviar miles de puntos; conserva caídas (received=0)."""
    if not points:
        return []
    size = max(1, -(-len(points) // max_points))
    series = []
    for start in range(0, len(points), size):
        chunk = points[start:start + size]
        rtts = [point.rtt_avg_ms for point in chunk if point.rtt_avg_ms is not None]
        series.append({
            "at": as_utc(chunk[-1].checked_at),
            "latency_ms": round(sum(rtts) / len(rtts), 2) if rtts else None,
            "loss_pct": round(sum(point.loss_pct for point in chunk) / len(chunk), 1),
            "down": any(point.received == 0 for point in chunk),
        })
    return series


def device_monitoring(db: Session, device: Device, hours: int, max_points: int = 240) -> dict:
    now = utcnow()
    state = db.get(DeviceState, device.id)
    points = list(db.scalars(select(ProbeResult).where(
        ProbeResult.device_id == device.id, ProbeResult.checked_at >= now - timedelta(hours=hours),
    ).order_by(ProbeResult.checked_at)))
    incidents = list(db.scalars(select(Incident).where(Incident.device_id == device.id).order_by(Incident.started_at.desc()).limit(20)))
    last = points[-1] if points else None
    return {
        "device_id": device.id,
        "monitored": device.monitoring_enabled and device.ip_address is not None and device.status != DeviceStatus.inactivo,
        **_state_dict(state),
        "last_rtt_min_ms": last.rtt_min_ms if last else None,
        "last_rtt_max_ms": last.rtt_max_ms if last else None,
        "last_error": last.error if last else None,
        "availability_24h": availability(db, [device.id], now - timedelta(hours=24)),
        "availability_7d": availability(db, [device.id], now - timedelta(days=7)),
        "latency_warn_ms": settings.latency_warn_ms,
        "loss_warn_pct": settings.loss_warn_pct,
        "series": _downsample(points, max_points),
        "incidents": [{
            "id": incident.id, "started_at": as_utc(incident.started_at), "ended_at": as_utc(incident.ended_at),
            "resolution": incident.resolution,
            "duration_seconds": int(((as_utc(incident.ended_at) or now) - as_utc(incident.started_at)).total_seconds()),
        } for incident in incidents],
    }

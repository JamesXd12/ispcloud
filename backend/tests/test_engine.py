"""Máquina de estados del monitoreo: caídas, recuperaciones, degradación e incidentes."""
from datetime import timedelta

from sqlalchemy import select

from app.core.db import SessionLocal
from app.core.timeutil import utcnow
from app.modules.devices.models import Device, DeviceKind
from app.modules.events.models import Event, EventType
from app.modules.monitoring.engine import Thresholds, apply_outcome, release_unmonitored
from app.modules.monitoring.models import DeviceState, Incident, LinkState, ProbeResult
from app.modules.monitoring.prober import ProbeOutcome

TH = Thresholds(failures_to_down=3, successes_to_up=2, latency_warn_ms=150, loss_warn_pct=20, degraded_checks=2)
OK = ProbeOutcome(sent=4, received=4, rtts_ms=(10, 12, 11, 13))
SLOW = ProbeOutcome(sent=4, received=4, rtts_ms=(200, 210, 190, 220))
LOSSY = ProbeOutcome(sent=4, received=2, rtts_ms=(10, 12))
DOWN = ProbeOutcome(sent=4, received=0)


def _device(db, ip="10.0.0.1"):
    device = Device(tenant_id="default", kind=DeviceKind.router, name="R1", ip_address=ip)
    db.add(device)
    db.commit()
    return device


def _run(db, device, outcomes, start=None):
    now = start or utcnow()
    for index, outcome in enumerate(outcomes):
        apply_outcome(db, device, outcome, now + timedelta(seconds=30 * index), TH)
        db.commit()
    return db.get(DeviceState, device.id)


def _events(db):
    return [event.type for event in db.scalars(select(Event).where(Event.type != EventType.device_registered).order_by(Event.id))]


def test_first_success_sets_online_without_event(client):
    with SessionLocal() as db:
        device = _device(db)
        state = _run(db, device, [OK])
        assert state.state == LinkState.online and state.up_since is not None
        assert _events(db) == []
        assert db.scalar(select(ProbeResult)).rtt_avg_ms == 11.5


def test_down_after_three_failures_and_recovery_after_two_successes(client):
    start = utcnow()
    with SessionLocal() as db:
        device = _device(db)
        state = _run(db, device, [OK, DOWN, DOWN], start)
        assert state.state == LinkState.online  # dos fallos aún no son caída
        state = _run(db, device, [DOWN], start + timedelta(seconds=90))
        assert state.state == LinkState.offline
        incident = db.scalar(select(Incident))
        # La caída se fecha en el primer chequeo fallido.
        assert abs((incident.started_at.replace(tzinfo=None) - (start + timedelta(seconds=30)).replace(tzinfo=None)).total_seconds()) < 1
        state = _run(db, device, [OK], start + timedelta(seconds=120))
        assert state.state == LinkState.offline  # una respuesta suelta no basta
        state = _run(db, device, [OK], start + timedelta(seconds=150))
        assert state.state == LinkState.online
        db.refresh(incident)
        assert incident.ended_at is not None and incident.resolution == "recovered"
        assert _events(db) == [EventType.device_down, EventType.device_up]
        up = db.scalar(select(Event).where(Event.type == EventType.device_up))
        assert up.details["downtimeSeconds"] == 120 and "2 min" in up.message


def test_unreachable_new_device_goes_offline(client):
    with SessionLocal() as db:
        device = _device(db)
        state = _run(db, device, [DOWN, DOWN, DOWN])
        assert state.state == LinkState.offline
        assert _events(db) == [EventType.device_down]


def test_degradation_needs_consecutive_checks_and_recovers(client):
    with SessionLocal() as db:
        device = _device(db)
        state = _run(db, device, [OK, SLOW])
        assert state.state == LinkState.online
        state = _run(db, device, [SLOW])
        assert state.state == LinkState.degraded
        state = _run(db, device, [LOSSY, OK])
        assert state.state == LinkState.online
        assert _events(db) == [EventType.high_latency, EventType.performance_recovered]


def test_packet_loss_event(client):
    with SessionLocal() as db:
        device = _device(db)
        _run(db, device, [OK, LOSSY, LOSSY])
        assert _events(db) == [EventType.packet_loss]


def test_ip_change_resets_state_and_closes_incident(client):
    with SessionLocal() as db:
        device = _device(db)
        _run(db, device, [DOWN, DOWN, DOWN])
        device.ip_address = "10.0.0.2"
        db.commit()
        state = _run(db, device, [OK])
        assert state.state == LinkState.online
        assert db.scalar(select(Incident)).resolution == "ip_changed"


def test_releasing_unmonitored_device_closes_incident(client):
    with SessionLocal() as db:
        device = _device(db)
        _run(db, device, [DOWN, DOWN, DOWN])
        release_unmonitored(db, set(), utcnow())
        db.commit()
        assert db.get(DeviceState, device.id) is None
        assert db.scalar(select(Incident)).resolution == "monitoring_stopped"

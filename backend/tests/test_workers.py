"""Los procesos monitor y notificador en modo --once (sin red: sonda y Meta falsas)."""
import asyncio

from app.workers import monitor, notifier
from tests.test_monitoring_api import FakeProber


def test_monitor_once_checks_devices_and_beats(client, monkeypatch):
    client.post("/api/devices", json={"kind": "router", "name": "Núcleo", "ipAddress": "10.0.0.1"})
    monkeypatch.setattr(monitor, "SystemPingProber", lambda *args: FakeProber({"10.0.0.1": True}))
    asyncio.run(monitor.main(once=True))
    status = client.get("/api/monitoring/status").json()
    assert status["running"] is True and status["devicesChecked"] == 1
    assert client.get("/api/monitoring/states").json()[0]["state"] == "online"


def test_monitor_error_is_recorded_once(client, monkeypatch):
    async def broken(*args, **kwargs):
        raise RuntimeError("base de datos bloqueada")
    monkeypatch.setattr(monitor, "SystemPingProber", lambda *args: FakeProber({}))
    monkeypatch.setattr(monitor, "run_cycle", broken)
    asyncio.run(monitor.main(once=True))
    asyncio.run(monitor.main(once=True))
    status = client.get("/api/monitoring/status").json()
    assert "bloqueada" in status["lastError"]
    assert len(client.get("/api/events", params={"type": "monitor_error"}).json()) == 1


def test_notifier_once_writes_heartbeat(client):
    assert client.get("/api/notifications/status").json()["running"] is False
    notifier.main(once=True)
    data = client.get("/api/notifications/status").json()
    assert data["running"] is True and data["lastError"] is None
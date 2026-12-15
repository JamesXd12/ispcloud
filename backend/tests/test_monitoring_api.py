"""Ciclo completo con una sonda falsa y lectura por la API."""
import asyncio

from app.core.db import SessionLocal
from app.core.timeutil import utcnow
from app.modules.monitoring.engine import Thresholds, run_cycle, write_heartbeat
from app.modules.monitoring.prober import ProbeOutcome

TH = Thresholds(failures_to_down=2, successes_to_up=1)


class FakeProber:
    """Responde según una tabla IP → alcanzable."""
    method = "fake"

    def __init__(self, reachable: dict[str, bool]):
        self.reachable = reachable

    async def probe(self, ip: str) -> ProbeOutcome:
        if self.reachable.get(ip):
            return ProbeOutcome(sent=4, received=4, rtts_ms=(20, 22, 21, 23))
        return ProbeOutcome(sent=4, received=0)


def _cycle(prober):
    report = asyncio.run(run_cycle(SessionLocal, prober, TH, max_parallel=10))
    with SessionLocal() as db:
        write_heartbeat(db, started_at=utcnow(), report=report, interval=30, method=prober.method, error=None)
    return report


def test_status_before_and_after_first_cycle(client):
    assert client.get("/api/monitoring/status").json()["running"] is False
    _cycle(FakeProber({}))
    status = client.get("/api/monitoring/status").json()
    assert status["running"] is True and status["lastCycleAt"].endswith("Z")


def test_overview_states_and_device_detail(client):
    up = client.post("/api/devices", json={"kind": "router", "name": "Núcleo", "ipAddress": "10.0.0.1"}).json()
    down = client.post("/api/devices", json={"kind": "olt", "name": "OLT Norte", "ipAddress": "10.0.0.2"}).json()
    client.post("/api/devices", json={"kind": "onu", "name": "ONU sin IP"})
    client.post("/api/devices", json={"kind": "switch", "name": "Excluido", "ipAddress": "10.0.0.3", "monitoringEnabled": False})
    prober = FakeProber({"10.0.0.1": True, "10.0.0.2": False})

    assert _cycle(prober).checked == 2  # sin IP y excluido no se chequean
    _cycle(prober)

    overview = client.get("/api/monitoring/overview").json()
    assert (overview["monitored"], overview["online"], overview["offline"]) == (2, 1, 1)
    assert overview["overall"] == "critical"
    assert overview["availability24h"] == 50.0
    assert overview["avgLatencyMs"] == 21.5
    assert [alert["name"] for alert in overview["alerts"]] == ["OLT Norte"]
    assert {event["type"] for event in overview["recentEvents"]} == {"device_registered", "device_down"}

    states = {item["deviceId"]: item["state"] for item in client.get("/api/monitoring/states").json()}
    assert states == {up["id"]: "online", down["id"]: "offline"}

    detail = client.get(f"/api/monitoring/devices/{down['id']}").json()
    assert detail["state"] == "offline" and detail["availability24h"] == 0.0
    assert len(detail["series"]) == 2 and all(point["down"] for point in detail["series"])
    assert detail["incidents"][0]["endedAt"] is None

    prober.reachable["10.0.0.2"] = True
    _cycle(prober)
    detail = client.get(f"/api/monitoring/devices/{down['id']}").json()
    assert detail["state"] == "online" and detail["incidents"][0]["resolution"] == "recovered"

    events = client.get("/api/events", params={"type": "device_up"}).json()
    assert len(events) == 1 and events[0]["deviceName"] == "OLT Norte"

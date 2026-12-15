"""Historial de eventos: filtros y paginación."""
from app.core.db import SessionLocal
from app.modules.devices.models import Device
from app.modules.events.models import EventType
from app.modules.events.service import record_event


def test_events_filters_and_pagination(client):
    first = client.post("/api/devices", json={"kind": "olt", "name": "OLT A", "ipAddress": "10.0.0.1"}).json()
    client.post("/api/devices", json={"kind": "router", "name": "Router B", "ipAddress": "10.0.0.2"})
    with SessionLocal() as db:
        device = db.get(Device, first["id"])
        record_event(db, "default", EventType.device_down, "OLT A no responde.", device=device)
        record_event(db, "default", EventType.device_up, "OLT A volvió.", device=device)
        record_event(db, "default", EventType.monitor_error, "Error del motor.")
        db.commit()

    all_events = client.get("/api/events").json()
    assert [e["type"] for e in all_events] == ["monitor_error", "device_up", "device_down", "device_registered", "device_registered"]
    assert all_events[0]["severity"] == "critical" and all_events[0]["createdAt"].endswith("Z")

    page = client.get("/api/events", params={"limit": 2}).json()
    older = client.get("/api/events", params={"limit": 10, "beforeId": page[-1]["id"]}).json()
    assert [e["id"] for e in page + older] == [e["id"] for e in all_events]

    by_type = client.get("/api/events", params=[("type", "device_down"), ("type", "device_up")]).json()
    assert {e["type"] for e in by_type} == {"device_down", "device_up"}
    by_device = client.get("/api/events", params={"deviceId": first["id"]}).json()
    assert len(by_device) == 3 and all(e["deviceName"] == "OLT A" for e in by_device)

    assert client.get("/api/events", params={"limit": 0}).status_code == 422
    assert client.get("/api/events", params={"type": "no_existe"}).status_code == 422


def test_deleting_device_keeps_its_events(client):
    device = client.post("/api/devices", json={"kind": "switch", "name": "Switch C", "ipAddress": "10.0.0.9"}).json()
    assert client.delete(f"/api/devices/{device['id']}").status_code == 204
    events = client.get("/api/events").json()
    assert events[0]["deviceName"] == "Switch C" and events[0]["deviceId"] is None
"""Pruebas de la API de dispositivos."""

OLT = {"kind": "olt", "name": "OLT Centro", "brand": "Huawei", "model": "MA5800-X7", "ipAddress": "10.0.0.10",
       "macAddress": "a4-5e-60-01-07-0d", "serialNumber": "HW123", "location": "Nodo Centro",
       "latitude": -0.95, "longitude": -80.45, "description": "OLT principal"}


def test_health(client):
    assert client.get("/api/health").json()["status"] == "ok"


def test_create_and_read_device(client):
    created = client.post("/api/devices", json=OLT)
    assert created.status_code == 201
    body = created.json()
    assert body["macAddress"] == "A4:5E:60:01:07:0D"
    assert body["status"] == "activo" and body["monitoringEnabled"] is True
    assert body["createdAt"].endswith("Z")
    assert client.get(f"/api/devices/{body['id']}").json()["name"] == "OLT Centro"
    assert [d["name"] for d in client.get("/api/devices").json()] == ["OLT Centro"]


def test_device_without_ip_is_allowed(client):
    response = client.post("/api/devices", json={"kind": "onu", "name": "ONU cliente 1"})
    assert response.status_code == 201
    assert response.json()["ipAddress"] is None


def test_validation_errors_are_per_field(client):
    response = client.post("/api/devices", json={**OLT, "ipAddress": "10.0.0.300", "macAddress": "xyz"})
    assert response.status_code == 422
    fields = response.json()["fields"]
    assert fields["ipAddress"] == "Dirección IP no válida."
    assert fields["macAddress"] == "Dirección MAC no válida."


def test_coordinates_must_come_together(client):
    response = client.post("/api/devices", json={"kind": "router", "name": "R1", "latitude": -1.0})
    assert response.status_code == 422


def test_duplicate_ip_is_rejected(client):
    client.post("/api/devices", json=OLT)
    response = client.post("/api/devices", json={"kind": "router", "name": "Otro", "ipAddress": "10.0.0.10"})
    assert response.status_code == 409
    assert "OLT Centro" in response.json()["detail"]


def test_update_keeps_own_ip_and_validates_parent(client):
    olt = client.post("/api/devices", json=OLT).json()
    onu = client.post("/api/devices", json={"kind": "onu", "name": "ONU 1", "parentId": olt["id"]}).json()
    updated = client.put(f"/api/devices/{olt['id']}", json={**OLT, "name": "OLT Centro 2"})
    assert updated.status_code == 200 and updated.json()["name"] == "OLT Centro 2"
    # Ciclo: la OLT no puede depender de su propia ONU.
    cycle = client.put(f"/api/devices/{olt['id']}", json={**OLT, "parentId": onu["id"]})
    assert cycle.status_code == 422
    missing = client.post("/api/devices", json={"kind": "onu", "name": "ONU 2", "parentId": "no-existe"})
    assert missing.status_code == 422


def test_filters(client):
    client.post("/api/devices", json=OLT)
    client.post("/api/devices", json={"kind": "mikrotik", "name": "Router núcleo", "ipAddress": "10.0.0.1"})
    assert [d["name"] for d in client.get("/api/devices", params={"kind": "mikrotik"}).json()] == ["Router núcleo"]
    assert [d["name"] for d in client.get("/api/devices", params={"q": "10.0.0.10"}).json()] == ["OLT Centro"]


def test_delete_detaches_children(client):
    olt = client.post("/api/devices", json=OLT).json()
    onu = client.post("/api/devices", json={"kind": "onu", "name": "ONU 1", "parentId": olt["id"]}).json()
    assert client.delete(f"/api/devices/{olt['id']}").status_code == 204
    assert client.get(f"/api/devices/{olt['id']}").status_code == 404
    assert client.get(f"/api/devices/{onu['id']}").json()["parentId"] is None

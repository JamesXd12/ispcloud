"""Notificaciones por WhatsApp. Meta se reemplaza por un transporte HTTP falso solo aquí."""
import hashlib
import hmac
import json
from datetime import timedelta

import httpx
import pytest
from sqlalchemy import select

from app.core.db import SessionLocal
from app.core.timeutil import utcnow
from app.modules.events.models import Event, EventType
from app.modules.events.service import record_event
from app.modules.notifications import dispatch, service, whatsapp
from app.modules.notifications.models import MessageStatus, NotificationMessage, WhatsAppConfig

TOKEN = "EAAtestTOKEN1234567890abcdefWXYZ"
APP_SECRET = "0123456789abcdef0123456789abcdef"
VERIFY = "mi-token-de-verificacion"


class FakeMeta:
    """Responde como Graph API y guarda las peticiones recibidas."""

    def __init__(self):
        self.requests: list[httpx.Request] = []
        self.send_errors: list[tuple[int, dict]] = []  # se consumen en orden
        self.phone_error: tuple[int, dict] | None = None
        self.counter = 0

    def handler(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        if request.method == "POST" and request.url.path.endswith("/messages"):
            if self.send_errors:
                status, error = self.send_errors.pop(0)
                return httpx.Response(status, json={"error": error})
            self.counter += 1
            return httpx.Response(200, json={"messages": [{"id": f"wamid.{self.counter}"}]})
        if "message_templates" in request.url.path:
            return httpx.Response(200, json={"data": [
                {"name": "alerta_caida", "language": "es", "status": "APPROVED", "category": "UTILITY",
                 "components": [{"type": "BODY", "text": "{{1}} ({{2}}) sin conexión desde {{3}}."}]},
                {"name": "borrador", "language": "es", "status": "PENDING", "components": []},
            ]})
        if self.phone_error:
            status, error = self.phone_error
            return httpx.Response(status, json={"error": error})
        return httpx.Response(200, json={"display_phone_number": "+593 99 000 0000", "verified_name": "ISP Demo", "id": "123456"})

    def sent_bodies(self) -> list[dict]:
        return [json.loads(r.content) for r in self.requests if r.method == "POST"]


@pytest.fixture()
def meta(monkeypatch):
    fake = FakeMeta()
    monkeypatch.setattr(service, "make_client",
                        lambda creds: whatsapp.WhatsAppClient(creds, http=httpx.Client(transport=httpx.MockTransport(fake.handler))))
    return fake


def configure(client, **extra):
    body = {"enabled": True, "phoneNumberId": "123456", "wabaId": "987654", "appId": "555555",
            "accessToken": TOKEN, "appSecret": APP_SECRET, "verifyToken": VERIFY, "cooldownMinutes": 15, **extra}
    response = client.put("/api/notifications/whatsapp", json=body)
    assert response.status_code == 200, response.text
    return response.json()


def setup_rule_and_recipient(client, event_type="device_down", variables=("nombre_equipo", "ip", "fecha_hora"), kinds=()):
    response = client.put(f"/api/notifications/rules/{event_type}", json={
        "templateName": "alerta_caida", "language": "es", "variables": list(variables), "deviceKinds": list(kinds)})
    assert response.status_code == 200, response.text
    response = client.post("/api/notifications/recipients", json={
        "name": "Técnico de turno", "phone": "099 123 4567", "eventTypes": [event_type, "device_up"]})
    assert response.status_code == 201, response.text
    return response.json()


def new_event(client, *, kind="olt", maintenance=False, minutes_ago=0, type_=EventType.device_down):
    device = client.post("/api/devices", json={"kind": kind, "name": f"OLT {utcnow().timestamp()}", "ipAddress": f"10.1.{len(client.get('/api/devices').json())}.1"}).json()
    with SessionLocal() as db:
        from app.modules.devices.models import Device
        dev = db.get(Device, device["id"])
        event = record_event(db, "default", type_, f"{dev.name} no responde.", device=dev, at=utcnow() - timedelta(minutes=minutes_ago),
                             details={"ip": dev.ip_address, "kind": kind, "location": "Nodo Norte", "maintenance": maintenance})
        db.commit()
        return event.id, dev.id


def run(now=None):
    with SessionLocal() as db:
        return dispatch.run_once(db, now)


def messages():
    with SessionLocal() as db:
        return list(db.scalars(select(NotificationMessage).order_by(NotificationMessage.id)))


# ── Configuración ─────────────────────────────────────────────────────────

def test_credentials_are_encrypted_and_never_returned(client):
    data = configure(client)
    assert data["hasAccessToken"] and data["accessTokenHint"] == "••••WXYZ"
    assert data["hasAppSecret"] and data["hasVerifyToken"]
    for response in (client.get("/api/notifications/whatsapp"), client.put("/api/notifications/whatsapp", json={"enabled": True, "phoneNumberId": "123456"})):
        assert TOKEN not in response.text and APP_SECRET not in response.text and VERIFY not in response.text
    with SessionLocal() as db:
        stored = db.get(WhatsAppConfig, "default")
        assert stored.access_token_enc and TOKEN not in stored.access_token_enc
    # Guardar sin token conserva el anterior.
    assert client.get("/api/notifications/whatsapp").json()["accessTokenHint"] == "••••WXYZ"

    cleared = client.delete("/api/notifications/whatsapp/credentials").json()
    assert not cleared["hasAccessToken"] and not cleared["enabled"]


def test_enable_requires_phone_id_and_token(client):
    response = client.put("/api/notifications/whatsapp", json={"enabled": True})
    assert response.status_code == 422
    assert set(response.json()["fields"]) == {"phoneNumberId", "accessToken"}
    response = client.put("/api/notifications/whatsapp", json={"enabled": False, "accessToken": "corto"})
    assert response.status_code == 422 and "accessToken" in response.json()["fields"]


def test_check_connection_ok_and_invalid_token(client, meta):
    configure(client)
    data = client.post("/api/notifications/whatsapp/check").json()
    assert data["status"] == "ok" and data["verifiedName"] == "ISP Demo"
    assert meta.requests[0].headers["Authorization"] == f"Bearer {TOKEN}"
    assert "/v23.0/123456" in str(meta.requests[0].url)

    meta.phone_error = (401, {"message": "Invalid OAuth access token.", "code": 190})
    data = client.post("/api/notifications/whatsapp/check").json()
    assert data["status"] == "error" and "token" in data["statusMessage"].lower()


def test_meta_templates_listed_with_parameter_count(client, meta):
    configure(client)
    templates = client.get("/api/notifications/whatsapp/templates").json()
    assert templates[0] == {"name": "alerta_caida", "language": "es", "status": "APPROVED", "category": "UTILITY",
                            "body": "{{1}} ({{2}}) sin conexión desde {{3}}.", "parameterCount": 3}


def test_test_message_success_and_failure(client, meta):
    configure(client)
    response = client.post("/api/notifications/whatsapp/test-message", json={"to": "+593 99 123 4567"})
    assert response.status_code == 200 and response.json()["status"] == "sent"
    body = meta.sent_bodies()[0]
    assert body["to"] == "593991234567" and body["template"] == {"name": "hello_world", "language": {"code": "en_US"}}

    meta.send_errors.append((400, {"message": "Recipient not in allowed list", "code": 131030}))
    data = client.post("/api/notifications/whatsapp/test-message", json={"to": "0991234567"}).json()
    assert data["status"] == "failed" and "lista de destinatarios permitidos" in data["error"]

    assert client.post("/api/notifications/whatsapp/test-message", json={"to": "12"}).status_code == 422


def test_recipient_phone_normalized_and_unique(client):
    first = client.post("/api/notifications/recipients", json={"name": "Ana", "phone": "099 123 4567", "eventTypes": ["device_down"]})
    assert first.json()["phone"] == "593991234567"
    duplicate = client.post("/api/notifications/recipients", json={"name": "Otra", "phone": "+593991234567", "eventTypes": ["device_down"]})
    assert duplicate.status_code == 409


# ── Notificador ───────────────────────────────────────────────────────────

def test_event_is_sent_with_template_variables(client, meta):
    configure(client)
    setup_rule_and_recipient(client)
    run()  # primera pasada: fija el cursor en el último evento existente
    event_id, _ = new_event(client)
    report = run()
    assert report.sent == 1
    body = meta.sent_bodies()[-1]
    params = [p["text"] for p in body["template"]["components"][0]["parameters"]]
    assert body["to"] == "593991234567" and body["template"]["name"] == "alerta_caida"
    assert params[0].startswith("OLT") and params[1].startswith("10.1.") and len(params[2]) == 16  # dd/mm/aaaa hh:mm
    sent = [m for m in messages() if m.event_id == event_id]
    assert len(sent) == 1 and sent[0].status == MessageStatus.sent and sent[0].wa_message_id
    assert run().sent == 0  # el mismo evento no se envía dos veces


def test_cooldown_maintenance_old_events_and_kind_filter(client, meta):
    configure(client, cooldownMinutes=15)
    setup_rule_and_recipient(client, kinds=["olt"])
    run()
    _, device_id = new_event(client)
    run()
    # Segunda caída del mismo equipo dentro de la pausa → omitida.
    with SessionLocal() as db:
        from app.modules.devices.models import Device
        record_event(db, "default", EventType.device_down, "otra vez", device=db.get(Device, device_id), details={"kind": "olt"})
        db.commit()
    new_event(client, maintenance=True)
    new_event(client, minutes_ago=120)
    new_event(client, kind="switch")  # la regla solo aplica a OLT: ni siquiera se registra
    report = run()
    assert report.sent == 0 and report.skipped == 3
    reasons = [m.error for m in messages() if m.status == MessageStatus.skipped]
    assert any("hace menos de 15 min" in r for r in reasons)
    assert any("mantenimiento" in r for r in reasons)
    assert any("antiguo" in r for r in reasons)
    assert len(messages()) == 4


def test_retry_on_temporary_error_then_success(client, meta):
    configure(client)
    setup_rule_and_recipient(client)
    run()
    new_event(client)
    meta.send_errors.append((500, {"message": "Service unavailable", "code": 131000}))
    report = run()
    assert report.retried == 1
    message = messages()[-1]
    assert message.status == MessageStatus.pending and message.attempts == 1
    assert run().sent == 0  # todavía no toca
    assert run(utcnow() + timedelta(minutes=2)).sent == 1
    assert messages()[-1].attempts == 2


def test_auth_error_fails_and_records_integration_event(client, meta):
    configure(client)
    setup_rule_and_recipient(client)
    # Una prueba manual previa ya dejó la conexión en error: aun así el fallo real deja evento.
    meta.phone_error = (401, {"message": "Error validating access token", "code": 190})
    client.post("/api/notifications/whatsapp/check")
    run()
    new_event(client)
    new_event(client)
    meta.send_errors += [(401, {"message": "Error validating access token", "code": 190})] * 2
    report = run()
    assert report.failed == 2
    assert client.get("/api/notifications/whatsapp").json()["status"] == "error"
    events = client.get("/api/events", params={"type": "integration_error"}).json()
    assert len(events) == 1  # el mismo error no se repite

    message_id = messages()[-1].id
    retried = client.post(f"/api/notifications/messages/{message_id}/retry")
    assert retried.status_code == 200 and retried.json()["status"] == "pending"
    assert run().sent == 1


def test_disabled_notifications_do_not_queue(client, meta):
    configure(client, enabled=False)
    setup_rule_and_recipient(client)
    run()
    new_event(client)
    assert run().planned == 0 and messages() == []


# ── Webhook ───────────────────────────────────────────────────────────────

def _signed(payload: dict) -> tuple[bytes, dict]:
    body = json.dumps(payload).encode()
    signature = "sha256=" + hmac.new(APP_SECRET.encode(), body, hashlib.sha256).hexdigest()
    return body, {"X-Hub-Signature-256": signature, "Content-Type": "application/json"}


def _status_payload(wamid: str, status: str, **extra) -> dict:
    return {"object": "whatsapp_business_account", "entry": [{"changes": [{"field": "messages", "value": {
        "metadata": {"phone_number_id": "123456"}, "statuses": [{"id": wamid, "status": status, **extra}]}}]}]}


def test_webhook_verification(client):
    configure(client)
    path = "/api/notifications/whatsapp/webhook"
    ok = client.get(path, params={"hub.mode": "subscribe", "hub.verify_token": VERIFY, "hub.challenge": "1158201444"})
    assert ok.status_code == 200 and ok.text == "1158201444"
    assert client.get(path, params={"hub.mode": "subscribe", "hub.verify_token": "otro", "hub.challenge": "x"}).status_code == 403


def test_webhook_status_updates_require_signature(client, meta):
    configure(client)
    client.post("/api/notifications/whatsapp/test-message", json={"to": "0991234567"})
    path = "/api/notifications/whatsapp/webhook"

    body, headers = _signed(_status_payload("wamid.1", "read"))
    assert client.post(path, content=body, headers={**headers, "X-Hub-Signature-256": "sha256=00"}).status_code == 403
    assert client.post(path, content=body, headers=headers).json() == {"applied": 1}
    body, headers = _signed(_status_payload("wamid.1", "delivered"))  # llega tarde: no retrocede
    client.post(path, content=body, headers=headers)
    assert messages()[-1].status == MessageStatus.read

    body, headers = _signed(_status_payload("wamid.1", "failed", errors=[{"code": 131026, "title": "Message undeliverable"}]))
    client.post(path, content=body, headers=headers)
    assert messages()[-1].status == MessageStatus.failed and "131026" in messages()[-1].error


def test_status_endpoint_counts(client, meta):
    configure(client)
    client.post("/api/notifications/whatsapp/test-message", json={"to": "0991234567"})
    run()
    data = client.get("/api/notifications/status").json()
    assert data["running"] is False  # el latido lo escribe el proceso, no run_once
    assert data["sent24h"] == 1 and data["pending"] == 0


# ── Casos límite ──────────────────────────────────────────────────────────

def test_token_unreadable_after_key_change(client, meta):
    """Si cambia ISP_SECRET_KEY el token guardado no se puede leer: se avisa, no se envía y queda evento."""
    from cryptography.fernet import Fernet
    configure(client)
    setup_rule_and_recipient(client)
    run()
    with SessionLocal() as db:
        db.get(WhatsAppConfig, "default").access_token_enc = Fernet(Fernet.generate_key()).encrypt(b"otro").decode()
        db.commit()
    data = client.get("/api/notifications/whatsapp").json()
    assert data["status"] == "error" and "ISP_SECRET_KEY" in data["statusMessage"] and data["accessTokenHint"] is None
    assert client.post("/api/notifications/whatsapp/check").status_code == 409
    new_event(client)
    report = run()
    assert report.failed == 1 and meta.sent_bodies() == []
    assert len(client.get("/api/events", params={"type": "integration_error"}).json()) == 1


def test_templates_need_waba_id(client, meta):
    configure(client, wabaId=None)
    response = client.get("/api/notifications/whatsapp/templates")
    assert response.status_code == 409 and "WABA" in response.json()["detail"]


def test_rule_validation_and_removal(client):
    bad = {"templateName": "Alerta Caída", "language": "español", "variables": ["no_existe"] + ["ip"] * 10}
    fields = client.put("/api/notifications/rules/device_down", json=bad).json()["fields"]
    assert {"templateName", "language", "variables"} <= set(fields)
    assert client.put("/api/notifications/rules/no_existe", json={"templateName": "a", "language": "es"}).status_code == 422

    rules = client.put("/api/notifications/rules/device_down", json={"templateName": "alerta_caida", "language": "es_MX", "variables": ["ip"]}).json()
    rule = next(r for r in rules if r["eventType"] == "device_down")
    assert rule["configured"] and rule["language"] == "es_MX" and rule["variables"] == ["ip"]
    rules = client.delete("/api/notifications/rules/device_down").json()
    assert not next(r for r in rules if r["eventType"] == "device_down")["configured"]
    assert len(rules) == len(EventType)


def test_recipient_update_delete_and_validation(client):
    created = client.post("/api/notifications/recipients", json={"name": "Ana", "phone": "0991234567", "eventTypes": ["device_down"]}).json()
    fields = client.post("/api/notifications/recipients", json={"name": "", "phone": "12", "eventTypes": []}).json()["fields"]
    assert {"name", "phone", "eventTypes"} <= set(fields)
    updated = client.put(f"/api/notifications/recipients/{created['id']}", json={
        "name": "Ana Pérez", "phone": "+51 987 654 321", "enabled": False, "eventTypes": ["device_up"]}).json()
    assert updated["phone"] == "51987654321" and updated["enabled"] is False and updated["eventTypes"] == ["device_up"]
    assert client.delete(f"/api/notifications/recipients/{created['id']}").status_code == 204
    assert client.delete(f"/api/notifications/recipients/{created['id']}").status_code == 404
    assert client.get("/api/notifications/recipients").json() == []


def test_history_filter_pagination_and_retry_rules(client, meta):
    configure(client)
    for _ in range(3):
        client.post("/api/notifications/whatsapp/test-message", json={"to": "0991234567"})
    meta.send_errors.append((400, {"message": "Recipient not in allowed list", "code": 131030}))
    failed = client.post("/api/notifications/whatsapp/test-message", json={"to": "0991234567"}).json()

    page = client.get("/api/notifications/messages", params={"limit": 2}).json()
    assert [m["id"] for m in page] == [failed["id"], failed["id"] - 1]
    older = client.get("/api/notifications/messages", params={"limit": 10, "beforeId": page[-1]["id"]}).json()
    assert len(older) == 2
    assert [m["id"] for m in client.get("/api/notifications/messages", params={"status": "failed"}).json()] == [failed["id"]]

    # Un mensaje de prueba fallido no se reintenta (no hay evento que volver a avisar).
    assert client.post(f"/api/notifications/messages/{failed['id']}/retry").status_code == 409
    assert client.post(f"/api/notifications/messages/{page[1]['id']}/retry").status_code == 409  # ya enviado
    assert client.post("/api/notifications/messages/99999/retry").status_code == 404


def test_messages_skipped_when_disabled_after_queueing(client, meta):
    configure(client)
    setup_rule_and_recipient(client)
    run()
    new_event(client)
    meta.send_errors.append((500, {"message": "Service unavailable", "code": 131000}))
    run()  # queda en cola para reintento
    configure(client, enabled=False)
    report = run(utcnow() + timedelta(minutes=2))
    assert report.skipped == 1 and messages()[-1].status == MessageStatus.skipped


def test_retries_stop_after_max_attempts(client, meta):
    configure(client)
    setup_rule_and_recipient(client)
    run()
    new_event(client)
    meta.send_errors += [(500, {"message": "Service unavailable", "code": 131000})] * dispatch.MAX_ATTEMPTS
    now = utcnow()
    for minutes in (0, 2, 8, 30):
        run(now + timedelta(minutes=minutes))
    message = messages()[-1]
    assert message.status == MessageStatus.failed and message.attempts == dispatch.MAX_ATTEMPTS


def test_variable_formatting():
    from datetime import datetime, timezone
    from app.modules.notifications import variables
    assert variables._duration(45) == "45 s"
    assert variables._duration(3 * 60) == "3 min"
    assert variables._duration(2 * 3600 + 5 * 60) == "2 h 5 min"
    assert variables._duration(86400 + 3600) == "1 d 1 h"
    assert variables._number(12.345, "ms") == "12,3 ms" and variables._number(20.0, "%") == "20 %"
    assert variables._number(None, "ms") == "—"
    assert variables.clean_parameter("a\r\nb\tc        d") == "a b c   d"  # Meta rechaza 4+ espacios seguidos
    assert variables.clean_parameter("   ") == "—"
    # America/Guayaquil es UTC-5 todo el año.
    assert variables.format_local(datetime(2026, 1, 1, 5, 0, tzinfo=timezone.utc)) == "01/01/2026 00:00"


def test_phone_normalization():
    from app.modules.notifications.schemas import normalize_phone
    assert normalize_phone("099 123 4567") == "593991234567"
    assert normalize_phone("991234567") == "593991234567"
    assert normalize_phone("+593 (99) 123-4567") == "593991234567"
    assert normalize_phone("00 34 612 345 678") == "34612345678"
    for bad in ("123", "abc", "+1234567890123456"):
        with pytest.raises(ValueError):
            normalize_phone(bad)

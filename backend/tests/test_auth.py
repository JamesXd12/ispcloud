"""Inicio de sesión, sesiones, roles, usuarios, registro de actividad y comando de instalación."""
import io
from datetime import timedelta

from fastapi.testclient import TestClient

from app import cli
from app.core.db import SessionLocal
from app.core.timeutil import utcnow
from app.main import app
from app.modules.auth.deps import SESSION_COOKIE
from app.modules.auth.models import Role, User, UserSession
from tests.conftest import TEST_PASSWORD, client_as, login, make_user

DEVICE = {"kind": "router", "name": "Núcleo", "ipAddress": "10.0.0.1"}


# ── Acceso sin sesión ─────────────────────────────────────────────────────

def test_everything_requires_a_session_except_public_endpoints(anon_client):
    assert anon_client.get("/api/auth/setup").json() == {"setupRequired": True}
    for path in ("/api/devices", "/api/events", "/api/monitoring/status", "/api/monitoring/overview",
                 "/api/notifications/whatsapp", "/api/notifications/variables", "/api/users", "/api/audit", "/api/auth/me"):
        response = anon_client.get(path)
        assert response.status_code == 401, path
        assert "Inicia sesión" in response.json()["detail"]
    assert anon_client.post("/api/devices", json=DEVICE).status_code == 401
    assert anon_client.get("/api/health").status_code == 200
    # El webhook de Meta no usa sesión (tiene su propia verificación).
    assert anon_client.get("/api/notifications/whatsapp/webhook", params={"hub.mode": "subscribe"}).status_code == 403


# ── Inicio y cierre de sesión ─────────────────────────────────────────────

def test_login_logout_and_cookie(anon_client):
    make_user(Role.operador, "ana@prueba.test", "Ana")
    assert anon_client.get("/api/auth/setup").json() == {"setupRequired": False}

    wrong = anon_client.post("/api/auth/login", json={"email": "ana@prueba.test", "password": "otra-clave-123"})
    unknown = anon_client.post("/api/auth/login", json={"email": "nadie@prueba.test", "password": "otra-clave-123"})
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json()["detail"] == unknown.json()["detail"]  # no revela si el correo existe

    response = anon_client.post("/api/auth/login", json={"email": "  ANA@prueba.test ", "password": TEST_PASSWORD})
    assert response.status_code == 200 and response.json()["role"] == "operador"
    assert "passwordHash" not in response.json()
    cookie = response.headers["set-cookie"]
    assert cookie.startswith(f"{SESSION_COOKIE}=") and "HttpOnly" in cookie and "SameSite=lax" in cookie
    token = anon_client.cookies.get(SESSION_COOKIE)
    with SessionLocal() as db:
        assert db.get(UserSession, token) is None  # la base guarda el hash, no el token

    me = anon_client.get("/api/auth/me").json()
    assert me["email"] == "ana@prueba.test" and me["lastLoginAt"].endswith("Z")
    assert anon_client.post("/api/auth/logout").status_code == 204
    assert anon_client.get("/api/auth/me").status_code == 401
    # Reusar el token después de cerrar sesión no sirve.
    reused = TestClient(app, cookies={SESSION_COOKIE: token})
    assert reused.get("/api/auth/me").status_code == 401


def test_lockout_after_failed_attempts(anon_client):
    make_user(Role.lectura, "luis@prueba.test")
    for _ in range(5):
        assert anon_client.post("/api/auth/login", json={"email": "luis@prueba.test", "password": "equivocada-123"}).status_code == 401
    locked = anon_client.post("/api/auth/login", json={"email": "luis@prueba.test", "password": TEST_PASSWORD})
    assert locked.status_code == 429 and "15 min" in locked.json()["detail"]
    with SessionLocal() as db:
        user = db.query(User).filter_by(email="luis@prueba.test").one()
        user.locked_until = utcnow() - timedelta(seconds=1)
        db.commit()
    login(anon_client, "luis@prueba.test")


def test_inactive_user_cannot_log_in(anon_client):
    user = make_user(Role.operador, "inactivo@prueba.test")
    with SessionLocal() as db:
        db.get(User, user.id).active = False
        db.commit()
    response = anon_client.post("/api/auth/login", json={"email": "inactivo@prueba.test", "password": TEST_PASSWORD})
    assert response.status_code == 401 and response.json()["detail"] == "Correo o contraseña incorrectos."


def test_session_expires_when_idle_and_slides_while_used(client):
    token = client.cookies.get(SESSION_COOKIE)
    from app.modules.auth.security import token_digest
    with SessionLocal() as db:
        session = db.get(UserSession, token_digest(token))
        session.last_seen_at = utcnow() - timedelta(hours=1)
        old_expiry = session.expires_at
        db.commit()
    assert client.get("/api/auth/me").status_code == 200
    with SessionLocal() as db:
        session = db.get(UserSession, token_digest(token))
        assert session.expires_at > old_expiry  # se renovó con el uso
        session.expires_at = utcnow() - timedelta(seconds=1)
        db.commit()
    assert client.get("/api/auth/me").status_code == 401
    with SessionLocal() as db:
        assert db.get(UserSession, token_digest(token)) is None


def test_cross_site_writes_are_rejected(client):
    evil = client.post("/api/devices", json=DEVICE, headers={"Origin": "https://sitio-ajeno.test"})
    assert evil.status_code == 403 and evil.json()["detail"] == "Origen no permitido."
    ok = client.post("/api/devices", json=DEVICE, headers={"Origin": "http://localhost:5173"})
    assert ok.status_code == 201


# ── Roles ─────────────────────────────────────────────────────────────────

def test_role_permissions(client):
    reader = client_as(Role.lectura)
    operator = client_as(Role.operador)

    assert reader.get("/api/devices").status_code == 200
    denied = reader.post("/api/devices", json=DEVICE)
    assert denied.status_code == 403 and "Lectura" in denied.json()["detail"]
    device = operator.post("/api/devices", json=DEVICE)
    assert device.status_code == 201
    device_id = device.json()["id"]
    assert reader.delete(f"/api/devices/{device_id}").status_code == 403
    assert operator.put(f"/api/devices/{device_id}", json={**DEVICE, "name": "Núcleo 2"}).status_code == 200

    # WhatsApp, destinatarios y plantillas: solo administrador. Reintentar avisos: operador.
    assert operator.get("/api/notifications/whatsapp").status_code == 200
    assert operator.put("/api/notifications/whatsapp", json={"enabled": False}).status_code == 403
    assert operator.post("/api/notifications/recipients", json={"name": "X", "phone": "0991234567", "eventTypes": ["device_down"]}).status_code == 403
    assert operator.put("/api/notifications/rules/device_down", json={"templateName": "x", "language": "es"}).status_code == 403
    assert operator.post("/api/notifications/whatsapp/test-message", json={"to": "0991234567"}).status_code == 403
    assert operator.post("/api/notifications/messages/999/retry").status_code == 404  # tiene permiso; el mensaje no existe
    assert reader.post("/api/notifications/messages/999/retry").status_code == 403

    for other in (reader, operator):
        assert other.get("/api/users").status_code == 403
        assert other.get("/api/audit").status_code == 403
    assert operator.post("/api/devices", json={**DEVICE, "ipAddress": "10.0.0.2"}, headers={"Origin": "http://localhost:5173"}).status_code == 201


# ── Usuarios ──────────────────────────────────────────────────────────────

def test_user_management(client):
    created = client.post("/api/users", json={"name": "Técnico", "email": "Tecnico@Prueba.test", "role": "operador", "password": TEST_PASSWORD})
    assert created.status_code == 201 and created.json()["email"] == "tecnico@prueba.test"
    user_id = created.json()["id"]
    duplicate = client.post("/api/users", json={"name": "Otro", "email": "tecnico@prueba.test", "role": "lectura", "password": TEST_PASSWORD})
    assert duplicate.status_code == 409 and "email" in duplicate.json()["fields"]
    weak = client.post("/api/users", json={"name": "", "email": "no-es-correo", "role": "jefe", "password": "corta"}).json()["fields"]
    assert {"name", "email", "role", "password"} <= set(weak)
    assert client.post("/api/users", json={"name": "X", "email": "x@prueba.test", "role": "lectura", "password": "aaaaaaaaaaaa"}).status_code == 422

    technician = login(TestClient(app), "tecnico@prueba.test")
    updated = client.put(f"/api/users/{user_id}", json={"name": "Técnico Norte", "email": "tecnico@prueba.test", "role": "lectura", "active": True})
    assert updated.json()["role"] == "lectura"
    assert technician.post("/api/devices", json=DEVICE).status_code == 403  # el rol nuevo aplica de inmediato

    client.put(f"/api/users/{user_id}", json={"name": "Técnico Norte", "email": "tecnico@prueba.test", "role": "lectura", "active": False})
    assert technician.get("/api/auth/me").status_code == 401  # desactivar cierra sus sesiones

    users = client.get("/api/users").json()
    assert [u["name"] for u in users] == ["Administrador de prueba", "Técnico Norte"]


def test_admin_cannot_lock_themselves_out(client):
    me = client.get("/api/auth/me").json()
    body = {"name": me["name"], "email": me["email"], "role": "admin", "active": True}
    assert client.put(f"/api/users/{me['id']}", json={**body, "active": False}).status_code == 409
    assert client.put(f"/api/users/{me['id']}", json={**body, "role": "operador"}).status_code == 409
    assert client.put(f"/api/users/{me['id']}", json={**body, "name": "Admin"}).status_code == 200


def test_password_change_and_reset(client):
    other_browser = login(TestClient(app), "admin@prueba.test")
    wrong = client.post("/api/auth/password", json={"currentPassword": "no-es-esta-123", "newPassword": "nueva-clave-456"})
    assert wrong.status_code == 422 and "currentPassword" in wrong.json()["fields"]
    assert client.post("/api/auth/password", json={"currentPassword": TEST_PASSWORD, "newPassword": "nueva-clave-456"}).status_code == 204
    assert client.get("/api/auth/me").status_code == 200           # esta sesión sigue
    assert other_browser.get("/api/auth/me").status_code == 401    # las demás se cierran
    login(TestClient(app), "admin@prueba.test", "nueva-clave-456")

    operator_user = make_user(Role.operador, "op@prueba.test")
    operator = login(TestClient(app), "op@prueba.test")
    assert client.post(f"/api/users/{operator_user.id}/password", json={"password": "asignada-por-admin-1"}).status_code == 204
    assert operator.get("/api/auth/me").status_code == 401
    login(TestClient(app), "op@prueba.test", "asignada-por-admin-1")


# ── Registro de actividad ─────────────────────────────────────────────────

def test_audit_log_records_actions_without_secrets(client):
    client.post("/api/auth/login", json={"email": "admin@prueba.test", "password": "equivocada-123"})
    device = client.post("/api/devices", json=DEVICE).json()
    client.delete(f"/api/devices/{device['id']}")
    token = "EAAsecretoNOdebeAparecer1234567890"
    client.put("/api/notifications/whatsapp", json={"enabled": False, "phoneNumberId": "123456", "accessToken": token})

    entries = client.get("/api/audit").json()
    actions = [entry["action"] for entry in entries]
    assert actions[:4] == ["whatsapp.config", "device.delete", "device.create", "auth.login_failed"]
    assert entries[1]["summary"] == "Eliminó el dispositivo Núcleo (10.0.0.1)"
    assert entries[1]["userName"] == "Administrador de prueba" and entries[1]["ip"]
    assert entries[0]["details"]["secretsChanged"] == ["access_token"]
    assert token not in client.get("/api/audit").text

    assert [e["action"] for e in client.get("/api/audit", params={"action": "device."}).json()] == ["device.delete", "device.create"]
    page = client.get("/api/audit", params={"limit": 2}).json()
    older = client.get("/api/audit", params={"beforeId": page[-1]["id"]}).json()
    assert older[0]["id"] < page[-1]["id"]


# ── Comando de instalación ────────────────────────────────────────────────

def test_cli_create_admin_and_set_password(anon_client, monkeypatch, capsys):
    monkeypatch.setattr("sys.stdin", io.StringIO("clave-del-admin-1\n"))
    assert cli.main(["create-admin", "--name", "Dueña", "--email", "duena@prueba.test", "--password-stdin"]) == 0
    assert "Administrador creado" in capsys.readouterr().out
    login(anon_client, "duena@prueba.test", "clave-del-admin-1")
    assert anon_client.get("/api/auth/me").json()["role"] == "admin"

    monkeypatch.setattr("sys.stdin", io.StringIO("corta\n"))
    assert cli.main(["create-admin", "--name", "Otro", "--email", "otro@prueba.test", "--password-stdin"]) == 1
    assert "al menos 10" in capsys.readouterr().err
    monkeypatch.setattr("sys.stdin", io.StringIO("clave-del-admin-2\n"))
    assert cli.main(["create-admin", "--name", "Repetida", "--email", "duena@prueba.test", "--password-stdin"]) == 1

    monkeypatch.setattr("sys.stdin", io.StringIO("﻿clave-recuperada-9\r\n"))  # BOM de PowerShell
    assert cli.main(["set-password", "--email", "duena@prueba.test", "--password-stdin"]) == 0
    assert anon_client.get("/api/auth/me").status_code == 401
    login(TestClient(app), "duena@prueba.test", "clave-recuperada-9")

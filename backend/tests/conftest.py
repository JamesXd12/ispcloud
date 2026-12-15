"""Cada prueba usa una base SQLite nueva creada con las migraciones reales."""
import os
import tempfile
from pathlib import Path

import pytest

_db_dir = tempfile.mkdtemp(prefix="isp-cloud-test-")
os.environ["ISP_DATABASE_URL"] = f"sqlite:///{Path(_db_dir, 'test.db').as_posix()}"
# Clave de cifrado propia de las pruebas (no se toca backend/.secret_key).
os.environ["ISP_SECRET_KEY"] = "Zm9yLXRlc3RzLW9ubHktMzItYnl0ZXMta2V5LWlzcC0="

from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.core.config import BACKEND_DIR  # noqa: E402
from app.core.db import SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.modules.auth import service as auth_service  # noqa: E402
from app.modules.auth.models import Role  # noqa: E402
from app.modules.auth.schemas import UserCreate  # noqa: E402

from app.modules.auth import security  # noqa: E402

# scrypt es lento a propósito; en las pruebas basta un costo bajo (cada hash guarda sus parámetros).
security.SCRYPT_N = 2**10

# Credenciales inventadas, solo existen en la base temporal de cada prueba.
TEST_PASSWORD = "clave-de-prueba-123"


def _alembic_config() -> Config:
    config = Config(str(BACKEND_DIR / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND_DIR / "migrations"))
    return config


def make_user(role: Role, email: str | None = None, name: str | None = None, password: str = TEST_PASSWORD):
    with SessionLocal() as db:
        return auth_service.create_user(db, "default", UserCreate(
            name=name or f"Usuario {role.value}", email=email or f"{role.value}@prueba.test", role=role, password=password))


def login(client: TestClient, email: str, password: str = TEST_PASSWORD) -> TestClient:
    response = client.post("/api/auth/login", json={"email": email, "password": password})
    assert response.status_code == 200, response.text
    return client


def client_as(role: Role, email: str | None = None) -> TestClient:
    """Otro navegador (otra cookie), con un usuario nuevo del rol indicado."""
    user = make_user(role, email)
    return login(TestClient(app), user.email)


@pytest.fixture()
def anon_client():
    """Sin sesión iniciada."""
    config = _alembic_config()
    command.downgrade(config, "base")
    command.upgrade(config, "head")
    with TestClient(app) as test_client:
        yield test_client
    engine.dispose()


@pytest.fixture()
def client(anon_client):
    """Con sesión de administrador (las pruebas de cada módulo no se ocupan de los permisos)."""
    make_user(Role.admin, "admin@prueba.test", "Administrador de prueba")
    return login(anon_client, "admin@prueba.test")

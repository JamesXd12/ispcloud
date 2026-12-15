"""
API de ISP Cloud. Ejecutar desde backend/:
    .venv\\Scripts\\python -m alembic upgrade head
    .venv\\Scripts\\python -m uvicorn app.main:app --port 8000 --reload
"""
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, RedirectResponse
from sqlalchemy import text

from app.core.config import settings
from app.core.db import engine
from app.core.errors import AppError
from app.modules.audit.router import router as audit_router
from app.modules.auth.router import router as auth_router
from app.modules.auth.router import users_router
from app.modules.devices.router import router as devices_router
from app.modules.events.router import router as events_router
from app.modules.monitoring.router import router as monitoring_router
from app.modules.notifications.router import router as notifications_router
from app.modules.notifications.service import WEBHOOK_PATH
from app.modules.notifications.webhook import router as whatsapp_webhook_router

app = FastAPI(title="ISP Cloud API", version="0.1.0")
# Con credenciales: el navegador envía la cookie de sesión si el frontend está en otro origen permitido.
app.add_middleware(CORSMiddleware, allow_origins=settings.cors_origin_list, allow_credentials=True, allow_methods=["*"], allow_headers=["*"])

UNSAFE_METHODS = {"POST", "PUT", "PATCH", "DELETE"}


def _allowed_origins(request: Request) -> set[str]:
    allowed = set(settings.cors_origin_list)
    allowed.add(f"{request.url.scheme}://{request.headers.get('host', '')}")
    if settings.public_base_url:
        allowed.add(settings.public_base_url.rstrip("/"))
    return allowed


@app.middleware("http")
async def check_origin(request: Request, call_next):
    """
    Defensa contra CSRF además de la cookie SameSite=Lax: un cambio enviado por un navegador
    desde otro sitio (cabecera Origin ajena) se rechaza. Clientes sin navegador no envían Origin.
    """
    origin = request.headers.get("origin")
    if (request.method in UNSAFE_METHODS and origin and request.url.path.startswith("/api/")
            and request.url.path != WEBHOOK_PATH and origin.rstrip("/") not in _allowed_origins(request)):
        return JSONResponse(status_code=403, content={"detail": "Origen no permitido."})
    return await call_next(request)


@app.exception_handler(AppError)
def app_error_handler(_request: Request, exc: AppError):
    content: dict = {"detail": exc.message}
    if exc.fields:
        content["fields"] = exc.fields
    return JSONResponse(status_code=exc.status_code, content=content)


@app.exception_handler(RequestValidationError)
def validation_error_handler(_request: Request, exc: RequestValidationError):
    """Devuelve un mensaje legible y, por campo, el primer error (para mostrarlo en el formulario)."""
    fields: dict[str, str] = {}
    for error in exc.errors():
        location = [str(part) for part in error.get("loc", []) if part != "body"]
        message = str(error.get("msg", "Valor no válido")).removeprefix("Value error, ")
        fields.setdefault(location[-1] if location else "_", message)
    first = next(iter(fields.values()), "Datos no válidos.")
    return JSONResponse(status_code=422, content={"detail": first, "fields": fields})


@app.get("/", include_in_schema=False)
def root():
    """La raíz lleva a la documentación interactiva de la API."""
    return RedirectResponse("/docs")


@app.get("/api/health", tags=["system"])
def health():
    """Comprueba que la API responde y que la base de datos es accesible."""
    with engine.connect() as connection:
        connection.execute(text("SELECT 1"))
    return {"status": "ok", "database": "ok", "version": app.version}


app.include_router(auth_router)
app.include_router(users_router)
app.include_router(audit_router)
app.include_router(devices_router)
app.include_router(events_router)
app.include_router(monitoring_router)
app.include_router(notifications_router)
app.include_router(whatsapp_webhook_router)

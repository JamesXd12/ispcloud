"""Entorno de Alembic: usa la misma URL y metadatos que la aplicación."""
from alembic import context

from app.core.config import settings
from app.core.db import Base, build_engine
from app.modules.audit import models as _audit  # noqa: F401  (registra las tablas)
from app.modules.auth import models as _auth  # noqa: F401
from app.modules.devices import models as _devices  # noqa: F401
from app.modules.events import models as _events  # noqa: F401
from app.modules.monitoring import models as _monitoring  # noqa: F401
from app.modules.notifications import models as _notifications  # noqa: F401

target_metadata = Base.metadata


def run_migrations_offline() -> None:
    context.configure(url=settings.database_url, target_metadata=target_metadata, literal_binds=True, render_as_batch=True)
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    connectable = context.config.attributes.get("connection")
    if connectable is not None:
        _run(connectable)
        return
    with build_engine(settings.database_url).connect() as connection:
        _run(connection)


def _run(connection) -> None:
    # render_as_batch permite ALTER TABLE en SQLite.
    context.configure(connection=connection, target_metadata=target_metadata, render_as_batch=True)
    with context.begin_transaction():
        context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()

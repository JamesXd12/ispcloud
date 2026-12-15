"""
Comandos de administración (ejecutar desde backend/):

    .venv\\Scripts\\python -m app.cli create-admin --name "Ana Pérez" --email ana@miisp.ec
    .venv\\Scripts\\python -m app.cli set-password --email ana@miisp.ec

La contraseña se pide por teclado (no queda en el historial de la consola). Para scripts,
`--password-stdin` la lee de la entrada estándar.

El primer administrador se crea aquí y no desde una página web, para que nadie que alcance
el panel antes que tú pueda adueñarse de él.
"""
import argparse
import getpass
import sys

from pydantic import ValidationError

from app.core.db import SessionLocal
from app.core.errors import AppError
from app.modules.audit import service as audit
from app.modules.auth import service
from app.modules.auth.schemas import check_password


def _read_password(from_stdin: bool) -> str:
    if from_stdin:
        # Windows PowerShell antepone un BOM al pasar texto por tubería: no es parte de la contraseña.
        password = sys.stdin.readline().rstrip("\r\n").lstrip("﻿")
    else:
        password = getpass.getpass("Contraseña: ")
        if getpass.getpass("Repite la contraseña: ") != password:
            raise AppError("Las contraseñas no coinciden.")
    check_password(password)
    return password


def create_admin(args) -> None:
    with SessionLocal() as db:
        password = _read_password(args.password_stdin)
        user = service.create_first_admin(db, args.name, args.email, password)
        audit.record(db, tenant_id=user.tenant_id, action="user.create", entity_id=user.id, user_name="Consola",
                     summary=f"Creó el administrador {user.name} desde la consola")
        print(f"Administrador creado: {user.name} <{user.email}>. Ya puedes iniciar sesión en el panel.")


def set_password(args) -> None:
    with SessionLocal() as db:
        user = service.get_user_by_email(db, args.email)
        if user is None:
            raise AppError("No existe un usuario con ese correo.")
        password = _read_password(args.password_stdin)
        service.reset_password(db, user.tenant_id, user.id, password)
        audit.record(db, tenant_id=user.tenant_id, action="user.password_reset", entity_id=user.id, user_name="Consola",
                     summary=f"Asignó una contraseña nueva a {user.name} desde la consola")
        print(f"Contraseña actualizada para {user.email}. Sus sesiones abiertas se cerraron.")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m app.cli", description="Administración de ISP Cloud")
    commands = parser.add_subparsers(dest="command", required=True)
    create = commands.add_parser("create-admin", help="Crea un usuario administrador")
    create.add_argument("--name", required=True)
    create.add_argument("--email", required=True)
    create.add_argument("--password-stdin", action="store_true", help="Lee la contraseña de la entrada estándar")
    create.set_defaults(handler=create_admin)
    reset = commands.add_parser("set-password", help="Cambia la contraseña de un usuario (p. ej. si la olvidó)")
    reset.add_argument("--email", required=True)
    reset.add_argument("--password-stdin", action="store_true")
    reset.set_defaults(handler=set_password)

    args = parser.parse_args(argv)
    try:
        args.handler(args)
    except (AppError, ValueError, ValidationError) as exc:
        message = exc.message if isinstance(exc, AppError) else (exc.errors()[0]["msg"] if isinstance(exc, ValidationError) else str(exc))
        print(f"Error: {message.removeprefix('Value error, ')}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())

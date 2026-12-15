"""
Resolución del tenant (ISP) de cada petición: el del usuario con sesión.

Toda ruta que dependa de `get_tenant_id` exige, por tanto, haber iniciado sesión.
Los procesos de monitoreo y notificación no pasan por aquí: usan `settings.default_tenant_id`.
"""
from fastapi import Depends

from app.modules.auth.deps import current_user
from app.modules.auth.models import User


def get_tenant_id(user: User = Depends(current_user)) -> str:
    return user.tenant_id

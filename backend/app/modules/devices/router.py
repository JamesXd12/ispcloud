"""Endpoints REST de dispositivos: /api/devices. Ver: cualquier usuario; cambiar: operador o administrador."""
from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.tenancy import get_tenant_id
from app.modules.audit import service as audit
from app.modules.auth.deps import require_role
from app.modules.auth.models import Role, User
from app.modules.devices import service
from app.modules.devices.models import DeviceKind
from app.modules.devices.schemas import DeviceCreate, DeviceOut, DeviceUpdate

router = APIRouter(prefix="/api/devices", tags=["devices"])
operator = require_role(Role.operador)


def _label(device) -> str:
    return f"{device.name} ({device.ip_address})" if device.ip_address else device.name


@router.get("", response_model=list[DeviceOut], response_model_by_alias=True)
def list_devices(kind: DeviceKind | None = None, q: str | None = None, db: Session = Depends(get_db), tenant_id: str = Depends(get_tenant_id)):
    return service.list_devices(db, tenant_id, kind, q)


@router.post("", response_model=DeviceOut, status_code=201)
def create_device(payload: DeviceCreate, request: Request, db: Session = Depends(get_db), user: User = Depends(operator)):
    device = service.create_device(db, user.tenant_id, payload)
    audit.record(db, tenant_id=user.tenant_id, action="device.create", entity_id=device.id, user=user, request=request,
                 summary=f"Registró el dispositivo {_label(device)}")
    return device


@router.get("/{device_id}", response_model=DeviceOut)
def get_device(device_id: str, db: Session = Depends(get_db), tenant_id: str = Depends(get_tenant_id)):
    return service.get_device(db, tenant_id, device_id)


@router.put("/{device_id}", response_model=DeviceOut)
def update_device(device_id: str, payload: DeviceUpdate, request: Request, db: Session = Depends(get_db), user: User = Depends(operator)):
    device = service.update_device(db, user.tenant_id, device_id, payload)
    audit.record(db, tenant_id=user.tenant_id, action="device.update", entity_id=device.id, user=user, request=request,
                 summary=f"Modificó el dispositivo {_label(device)}")
    return device


@router.delete("/{device_id}", status_code=204)
def delete_device(device_id: str, request: Request, db: Session = Depends(get_db), user: User = Depends(operator)):
    label = _label(service.get_device(db, user.tenant_id, device_id))
    service.delete_device(db, user.tenant_id, device_id)
    audit.record(db, tenant_id=user.tenant_id, action="device.delete", entity_id=device_id, user=user, request=request,
                 summary=f"Eliminó el dispositivo {label}")
    return Response(status_code=204)

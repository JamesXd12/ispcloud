"""Reglas de negocio de dispositivos. Los routers HTTP solo traducen a/desde aquí."""
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.modules.devices.models import Device, DeviceKind
from app.modules.devices.schemas import DeviceFields
from app.modules.events.models import EventType
from app.modules.events.service import record_event


class DeviceError(AppError):
    """Error de negocio de dispositivos con un código HTTP sugerido."""


def list_devices(db: Session, tenant_id: str, kind: DeviceKind | None = None, query: str | None = None) -> list[Device]:
    stmt = select(Device).where(Device.tenant_id == tenant_id)
    if kind:
        stmt = stmt.where(Device.kind == kind)
    if query and query.strip():
        like = f"%{query.strip()}%"
        stmt = stmt.where(or_(*(column.ilike(like) for column in (
            Device.name, Device.ip_address, Device.mac_address, Device.serial_number, Device.brand, Device.model, Device.location,
        ))))
    return list(db.scalars(stmt.order_by(Device.name)))


def get_device(db: Session, tenant_id: str, device_id: str) -> Device:
    device = db.scalar(select(Device).where(Device.tenant_id == tenant_id, Device.id == device_id))
    if device is None:
        raise DeviceError("Dispositivo no encontrado.", 404)
    return device


def _check_ip_free(db: Session, tenant_id: str, ip: str | None, exclude_id: str | None = None) -> None:
    if ip is None:
        return
    stmt = select(Device.name).where(Device.tenant_id == tenant_id, Device.ip_address == ip)
    if exclude_id:
        stmt = stmt.where(Device.id != exclude_id)
    owner = db.scalar(stmt)
    if owner:
        raise DeviceError(f"La IP {ip} ya está registrada en «{owner}».", 409)


def _check_parent(db: Session, tenant_id: str, parent_id: str | None, device_id: str | None = None) -> None:
    """El equipo padre debe existir en el mismo tenant y no puede formar un ciclo."""
    current = parent_id
    seen: set[str] = set()
    while current:
        if current == device_id:
            raise DeviceError("Un equipo no puede depender de sí mismo ni de un equipo que depende de él.")
        if current in seen:
            break
        seen.add(current)
        parent = db.scalar(select(Device).where(Device.tenant_id == tenant_id, Device.id == current))
        if parent is None:
            raise DeviceError("El equipo del que depende no existe.")
        current = parent.parent_id


def create_device(db: Session, tenant_id: str, data: DeviceFields) -> Device:
    _check_ip_free(db, tenant_id, data.ip_address)
    _check_parent(db, tenant_id, data.parent_id)
    device = Device(tenant_id=tenant_id, **data.model_dump())
    db.add(device)
    db.flush()  # asigna el id para el evento
    record_event(db, tenant_id, EventType.device_registered,
                 f"Nuevo dispositivo registrado: {device.name}{f' ({device.ip_address})' if device.ip_address else ''}.",
                 device=device, details={"ip": device.ip_address, "kind": device.kind.value, "location": device.location})
    db.commit()
    db.refresh(device)
    return device


def update_device(db: Session, tenant_id: str, device_id: str, data: DeviceFields) -> Device:
    device = get_device(db, tenant_id, device_id)
    _check_ip_free(db, tenant_id, data.ip_address, exclude_id=device_id)
    _check_parent(db, tenant_id, data.parent_id, device_id=device_id)
    for field, value in data.model_dump().items():
        setattr(device, field, value)
    db.commit()
    db.refresh(device)
    return device


def delete_device(db: Session, tenant_id: str, device_id: str) -> None:
    device = get_device(db, tenant_id, device_id)
    # Los equipos que dependían de este quedan sin padre (no se borran en cascada).
    for child in db.scalars(select(Device).where(Device.tenant_id == tenant_id, Device.parent_id == device_id)):
        child.parent_id = None
    db.delete(device)
    db.commit()

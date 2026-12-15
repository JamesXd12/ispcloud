"""Tabla de dispositivos

Revision ID: 0001_devices
Revises:
Create Date: 2026-12-14
"""
from alembic import op
import sqlalchemy as sa

revision = "0001_devices"
down_revision = None
branch_labels = None
depends_on = None

DEVICE_KINDS = ("olt", "onu", "mikrotik", "router", "switch", "server", "other")
DEVICE_STATUSES = ("activo", "mantenimiento", "inactivo")


def upgrade() -> None:
    op.create_table(
        "devices",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("tenant_id", sa.String(64), nullable=False),
        sa.Column("kind", sa.Enum(*DEVICE_KINDS, name="devicekind", native_enum=False, length=16), nullable=False),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("brand", sa.String(80)),
        sa.Column("model", sa.String(80)),
        sa.Column("ip_address", sa.String(45)),
        sa.Column("mac_address", sa.String(17)),
        sa.Column("serial_number", sa.String(80)),
        sa.Column("location", sa.String(160)),
        sa.Column("latitude", sa.Float),
        sa.Column("longitude", sa.Float),
        sa.Column("description", sa.Text),
        sa.Column("status", sa.Enum(*DEVICE_STATUSES, name="devicestatus", native_enum=False, length=16), nullable=False),
        sa.Column("monitoring_enabled", sa.Boolean, nullable=False),
        sa.Column("parent_id", sa.String(36), sa.ForeignKey("devices.id", ondelete="SET NULL")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("tenant_id", "ip_address", name="uq_devices_tenant_ip"),
    )
    op.create_index("ix_devices_tenant_id", "devices", ["tenant_id"])


def downgrade() -> None:
    op.drop_index("ix_devices_tenant_id", table_name="devices")
    op.drop_table("devices")

"""Add saved_properties table

Revision ID: 0002_saved_properties
Revises: 0001_initial_schema
Create Date: 2026-12-17
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0002_saved_properties"
down_revision: Union[str, None] = "0001_initial_schema"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "saved_properties" not in inspector.get_table_names():
        op.create_table(
            "saved_properties",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("property_id", sa.Integer(), sa.ForeignKey("properties.id", ondelete="CASCADE"), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
            sa.UniqueConstraint("user_id", "property_id", name="uq_user_saved_property"),
        )
        op.create_index("ix_saved_properties_user_id", "saved_properties", ["user_id"])
        op.create_index("ix_saved_properties_property_id", "saved_properties", ["property_id"])


def downgrade() -> None:
    op.drop_table("saved_properties")

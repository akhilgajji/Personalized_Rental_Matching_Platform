"""Support preference-based property feedback and nullable booking_id on reviews

Revision ID: 0003_preference_reviews
Revises: 0002_saved_properties
Create Date: 2026-12-17
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0003_preference_reviews"
down_revision: Union[str, None] = "0002_saved_properties"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    cols = {c["name"]: c for c in inspector.get_columns("reviews")}

    with op.batch_alter_table("reviews") as batch_op:
        if cols.get("booking_id") and not cols["booking_id"]["nullable"]:
            batch_op.alter_column("booking_id", existing_type=sa.Integer(), nullable=True)
        if "preference_fit" not in cols:
            batch_op.add_column(sa.Column("preference_fit", sa.Float(), nullable=True))
        if "preference_tags" not in cols:
            batch_op.add_column(sa.Column("preference_tags", sa.JSON(), nullable=True))
        if "preference_snapshot" not in cols:
            batch_op.add_column(sa.Column("preference_snapshot", sa.JSON(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("reviews") as batch_op:
        batch_op.drop_column("preference_snapshot")
        batch_op.drop_column("preference_tags")
        batch_op.drop_column("preference_fit")
        batch_op.alter_column("booking_id", existing_type=sa.Integer(), nullable=False)

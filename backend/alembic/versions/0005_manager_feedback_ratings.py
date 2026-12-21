"""Add manager_rating and manager_feedback columns to reviews

Revision ID: 0005_manager_feedback_ratings
Revises: 0004_password_reset_tokens
Create Date: 2026-12-18
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0005_manager_feedback_ratings"
down_revision: Union[str, None] = "0004_password_reset_tokens"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    cols = {c["name"] for c in inspector.get_columns("reviews")}

    with op.batch_alter_table("reviews") as batch_op:
        if "manager_rating" not in cols:
            batch_op.add_column(sa.Column("manager_rating", sa.Float(), nullable=True))
        if "manager_feedback" not in cols:
            batch_op.add_column(sa.Column("manager_feedback", sa.Text(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("reviews") as batch_op:
        batch_op.drop_column("manager_feedback")
        batch_op.drop_column("manager_rating")

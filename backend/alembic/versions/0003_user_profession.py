"""Add profession field to users table.

Revision ID: 0003_user_profession
Revises: 0002_verification_and_feedback
Create Date: 2026-12-03 14:20:00.000000
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0003_user_profession"
down_revision: str | None = "0002_verification_and_feedback"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column("profession", sa.String(32), nullable=False, server_default="student"),
    )


def downgrade() -> None:
    op.drop_column("users", "profession")

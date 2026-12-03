"""Add student/driver verification, local upload paths, feedback, and suspension fields.

Revision ID: 0002_verification_and_feedback
Revises: 0001_initial_schema
Create Date: 2026-12-03 13:30:00.000000
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0002_verification_and_feedback"
down_revision: str | None = "0001_initial_schema"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("users", sa.Column("department", sa.String(120), nullable=True))
    op.add_column("users", sa.Column("academic_year", sa.String(40), nullable=True))
    op.add_column("users", sa.Column("bio", sa.String(280), nullable=True))
    op.add_column(
        "users", sa.Column("role", sa.String(24), nullable=False, server_default="user")
    )

    op.add_column("users", sa.Column("student_id_number", sa.String(64), nullable=True))
    op.add_column("users", sa.Column("student_id_image_path", sa.String(255), nullable=True))
    op.add_column(
        "users",
        sa.Column(
            "student_verification_status",
            sa.String(24),
            nullable=False,
            server_default="unverified",
        ),
    )
    op.add_column("users", sa.Column("student_rejection_reason", sa.String(255), nullable=True))

    op.add_column("users", sa.Column("driving_license_number", sa.String(64), nullable=True))
    op.add_column("users", sa.Column("driver_license_image_path", sa.String(255), nullable=True))
    op.add_column("users", sa.Column("vehicle_rc_image_path", sa.String(255), nullable=True))
    op.add_column(
        "users",
        sa.Column(
            "driver_verification_status",
            sa.String(24),
            nullable=False,
            server_default="unverified",
        ),
    )
    op.add_column("users", sa.Column("driver_rejection_reason", sa.String(255), nullable=True))

    op.add_column(
        "users",
        sa.Column("is_suspended", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.add_column(
        "users",
        sa.Column("is_banned", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.add_column("users", sa.Column("suspension_reason", sa.String(255), nullable=True))
    op.add_column(
        "users",
        sa.Column("negative_report_count", sa.Integer(), nullable=False, server_default="0"),
    )
    op.add_column(
        "users",
        sa.Column("rating_avg", sa.Float(), nullable=False, server_default="0"),
    )
    op.add_column(
        "users",
        sa.Column("rating_count", sa.Integer(), nullable=False, server_default="0"),
    )

    op.add_column("vehicles", sa.Column("registration_number", sa.String(40), nullable=True))

    op.create_table(
        "ride_feedbacks",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("trip_id", sa.Uuid(), nullable=False),
        sa.Column("driver_id", sa.Uuid(), nullable=False),
        sa.Column("passenger_id", sa.Uuid(), nullable=False),
        sa.Column("rating", sa.Integer(), nullable=False),
        sa.Column("comment", sa.String(500), nullable=False, server_default=""),
        sa.Column(
            "is_negative_report",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
        sa.Column("report_reason", sa.String(255), nullable=True),
        sa.ForeignKeyConstraint(["trip_id"], ["trips.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["driver_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["passenger_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("trip_id", "passenger_id", name="uq_feedback_trip_passenger"),
    )
    op.create_index("ix_ride_feedbacks_trip_id", "ride_feedbacks", ["trip_id"])
    op.create_index("ix_ride_feedbacks_driver_id", "ride_feedbacks", ["driver_id"])
    op.create_index("ix_ride_feedbacks_passenger_id", "ride_feedbacks", ["passenger_id"])


def downgrade() -> None:
    op.drop_index("ix_ride_feedbacks_passenger_id", table_name="ride_feedbacks")
    op.drop_index("ix_ride_feedbacks_driver_id", table_name="ride_feedbacks")
    op.drop_index("ix_ride_feedbacks_trip_id", table_name="ride_feedbacks")
    op.drop_table("ride_feedbacks")
    op.drop_column("vehicles", "registration_number")
    for col in [
        "rating_count",
        "rating_avg",
        "negative_report_count",
        "suspension_reason",
        "is_banned",
        "is_suspended",
        "driver_rejection_reason",
        "driver_verification_status",
        "vehicle_rc_image_path",
        "driver_license_image_path",
        "driving_license_number",
        "student_rejection_reason",
        "student_verification_status",
        "student_id_image_path",
        "student_id_number",
        "role",
        "bio",
        "academic_year",
        "department",
    ]:
        op.drop_column("users", col)

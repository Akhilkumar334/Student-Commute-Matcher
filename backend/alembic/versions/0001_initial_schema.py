"""Initial PostgreSQL schema for CommuteX.

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-03
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0001_initial_schema"
down_revision: str | None = None
branch_labels: str | tuple[str, ...] | None = None
depends_on: str | tuple[str, ...] | None = None

JSONB_VARIANT = sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql")


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("firebase_uid", sa.String(length=128), nullable=True),
        sa.Column("full_name", sa.String(length=120), nullable=False),
        sa.Column("initials", sa.String(length=8), nullable=False),
        sa.Column("email", sa.String(length=255), nullable=True),
        sa.Column("phone", sa.String(length=32), nullable=True),
        sa.Column("campus_name", sa.String(length=120), nullable=False),
        sa.Column("home_area", sa.String(length=120), nullable=False),
        sa.Column("is_verified", sa.Boolean(), nullable=False),
        sa.Column("auth_provider", sa.String(length=32), nullable=False),
        sa.Column("avatar_tone", sa.String(length=16), nullable=False),
        sa.Column("shared_trips_count", sa.Integer(), nullable=False),
        sa.Column("fcm_token", sa.String(length=255), nullable=True),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_users_firebase_uid", "users", ["firebase_uid"], unique=True)
    op.create_index("ix_users_email", "users", ["email"], unique=True)
    op.create_index("ix_users_phone", "users", ["phone"], unique=True)

    op.create_table(
        "vehicles",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("owner_id", sa.Uuid(), nullable=False),
        sa.Column("vehicle_type", sa.String(length=16), nullable=False),
        sa.Column("label", sa.String(length=120), nullable=False),
        sa.Column("total_passenger_capacity", sa.Integer(), nullable=False),
        sa.Column("has_ac", sa.Boolean(), nullable=False),
        sa.Column("is_default", sa.Boolean(), nullable=False),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_vehicles_owner_id", "vehicles", ["owner_id"], unique=False)

    op.create_table(
        "commute_preferences",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("default_origin", sa.String(length=120), nullable=False),
        sa.Column("origin_landmark", sa.String(length=120), nullable=False),
        sa.Column("origin_lat", sa.Float(), nullable=False),
        sa.Column("origin_lng", sa.Float(), nullable=False),
        sa.Column("default_destination", sa.String(length=120), nullable=False),
        sa.Column("dest_gate", sa.String(length=120), nullable=False),
        sa.Column("dest_lat", sa.Float(), nullable=False),
        sa.Column("dest_lng", sa.Float(), nullable=False),
        sa.Column("default_departure_time", sa.Time(), nullable=False),
        sa.Column("max_detour_km", sa.Float(), nullable=False),
        sa.Column("pickup_flexibility_min", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id"),
    )

    op.create_table(
        "trips",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("driver_id", sa.Uuid(), nullable=False),
        sa.Column("vehicle_id", sa.Uuid(), nullable=True),
        sa.Column("origin_name", sa.String(length=120), nullable=False),
        sa.Column("origin_landmark", sa.String(length=120), nullable=False),
        sa.Column("origin_lat", sa.Float(), nullable=False),
        sa.Column("origin_lng", sa.Float(), nullable=False),
        sa.Column("destination_name", sa.String(length=120), nullable=False),
        sa.Column("destination_gate", sa.String(length=120), nullable=False),
        sa.Column("dest_lat", sa.Float(), nullable=False),
        sa.Column("dest_lng", sa.Float(), nullable=False),
        sa.Column("route_waypoints", JSONB_VARIANT, nullable=False),
        sa.Column("departure_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("total_seats", sa.Integer(), nullable=False),
        sa.Column("available_seats", sa.Integer(), nullable=False),
        sa.Column("max_detour_km", sa.Float(), nullable=False),
        sa.Column("pickup_flexibility_min", sa.Integer(), nullable=False),
        sa.Column("has_ac", sa.Boolean(), nullable=False),
        sa.Column("vehicle_type", sa.String(length=16), nullable=False),
        sa.Column("estimated_distance_km", sa.Float(), nullable=False),
        sa.Column("estimated_saving_inr", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column("estimated_co2_kg", sa.Float(), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.ForeignKeyConstraint(["driver_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["vehicle_id"], ["vehicles.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_trips_driver_id", "trips", ["driver_id"], unique=False)
    op.create_index("ix_trips_departure_at", "trips", ["departure_at"], unique=False)
    op.create_index("ix_trips_status", "trips", ["status"], unique=False)

    op.create_table(
        "ride_requests",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("trip_id", sa.Uuid(), nullable=False),
        sa.Column("passenger_id", sa.Uuid(), nullable=False),
        sa.Column("pickup_name", sa.String(length=120), nullable=False),
        sa.Column("pickup_lat", sa.Float(), nullable=False),
        sa.Column("pickup_lng", sa.Float(), nullable=False),
        sa.Column("dropoff_name", sa.String(length=120), nullable=False),
        sa.Column("match_score", sa.Integer(), nullable=False),
        sa.Column("route_overlap_pct", sa.Integer(), nullable=False),
        sa.Column("time_compatibility_pct", sa.Integer(), nullable=False),
        sa.Column("detour_km", sa.Float(), nullable=False),
        sa.Column("estimated_saving_inr", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.Column("reassigned_from_trip_id", sa.Uuid(), nullable=True),
        sa.ForeignKeyConstraint(["passenger_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["reassigned_from_trip_id"], ["trips.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["trip_id"], ["trips.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_ride_requests_trip_id", "ride_requests", ["trip_id"], unique=False)
    op.create_index("ix_ride_requests_passenger_id", "ride_requests", ["passenger_id"], unique=False)
    op.create_index("ix_ride_requests_status", "ride_requests", ["status"], unique=False)

    op.create_table(
        "rebalance_events",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("cancelled_trip_id", sa.Uuid(), nullable=False),
        sa.Column("passenger_id", sa.Uuid(), nullable=False),
        sa.Column("selected_trip_id", sa.Uuid(), nullable=True),
        sa.Column("candidate_snapshots", JSONB_VARIANT, nullable=False),
        sa.Column("total_affected_passengers", sa.Integer(), nullable=False),
        sa.Column("reassigned_passengers", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.ForeignKeyConstraint(["cancelled_trip_id"], ["trips.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["passenger_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["selected_trip_id"], ["trips.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_rebalance_events_cancelled_trip_id", "rebalance_events", ["cancelled_trip_id"], unique=False)
    op.create_index("ix_rebalance_events_passenger_id", "rebalance_events", ["passenger_id"], unique=False)
    op.create_index("ix_rebalance_events_status", "rebalance_events", ["status"], unique=False)

    op.create_table(
        "notifications",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.String(length=32), nullable=False),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("body", sa.String(length=400), nullable=False),
        sa.Column("payload", JSONB_VARIANT, nullable=False),
        sa.Column("is_read", sa.Boolean(), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_notifications_user_id", "notifications", ["user_id"], unique=False)

    op.create_table(
        "impact_records",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("trip_id", sa.Uuid(), nullable=True),
        sa.Column("ride_request_id", sa.Uuid(), nullable=True),
        sa.Column("amount_saved_inr", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column("co2_avoided_kg", sa.Float(), nullable=False),
        sa.Column("distance_avoided_km", sa.Float(), nullable=False),
        sa.Column("seats_shared", sa.Integer(), nullable=False),
        sa.Column("recorded_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["ride_request_id"], ["ride_requests.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["trip_id"], ["trips.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_impact_records_user_id", "impact_records", ["user_id"], unique=False)
    op.create_index("ix_impact_records_recorded_at", "impact_records", ["recorded_at"], unique=False)


def downgrade() -> None:
    op.drop_table("impact_records")
    op.drop_table("notifications")
    op.drop_table("rebalance_events")
    op.drop_table("ride_requests")
    op.drop_table("trips")
    op.drop_table("commute_preferences")
    op.drop_table("vehicles")
    op.drop_table("users")

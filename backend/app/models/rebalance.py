"""Rebalancing, notification, and sustainability impact ORM models."""

from __future__ import annotations

import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, Numeric, String, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, JSONType, UUIDTimestampMixin, utc_now


class RebalanceEvent(UUIDTimestampMixin, Base):
    """Tracks disruption detection and alternate trip reassignment for affected riders."""

    __tablename__ = "rebalance_events"

    cancelled_trip_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("trips.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    passenger_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    selected_trip_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid,
        ForeignKey("trips.id", ondelete="SET NULL"),
        nullable=True,
    )
    candidate_snapshots: Mapped[list[dict]] = mapped_column(JSONType, default=list, nullable=False)
    total_affected_passengers: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    reassigned_passengers: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="pending", index=True, nullable=False)


class Notification(UUIDTimestampMixin, Base):
    """In-app notification powering the header bell and disruption modal."""

    __tablename__ = "notifications"

    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    kind: Mapped[str] = mapped_column(String(32), default="rebalance", nullable=False)
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    body: Mapped[str] = mapped_column(String(400), nullable=False)
    payload: Mapped[dict] = mapped_column(JSONType, default=dict, nullable=False)
    is_read: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)


class ImpactRecord(UUIDTimestampMixin, Base):
    """Ledger entry recording money saved, CO2 avoided, and vehicle km removed."""

    __tablename__ = "impact_records"

    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    trip_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid,
        ForeignKey("trips.id", ondelete="SET NULL"),
        nullable=True,
    )
    ride_request_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid,
        ForeignKey("ride_requests.id", ondelete="SET NULL"),
        nullable=True,
    )
    amount_saved_inr: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    co2_avoided_kg: Mapped[float] = mapped_column(Float, nullable=False)
    distance_avoided_km: Mapped[float] = mapped_column(Float, nullable=False)
    seats_shared: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    recorded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utc_now,
        index=True,
        nullable=False,
    )

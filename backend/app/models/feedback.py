"""Ride feedback, rating, and negative report ORM model."""

from __future__ import annotations

import uuid

from sqlalchemy import Boolean, ForeignKey, Integer, String, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, UUIDTimestampMixin


class RideFeedback(UUIDTimestampMixin, Base):
    """Passenger rating, review, and optional negative report for a completed trip."""

    __tablename__ = "ride_feedbacks"
    __table_args__ = (
        UniqueConstraint("trip_id", "passenger_id", name="uq_feedback_trip_passenger"),
    )

    trip_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("trips.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    driver_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    passenger_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    rating: Mapped[int] = mapped_column(Integer, nullable=False)
    comment: Mapped[str] = mapped_column(String(500), default="", nullable=False)
    is_negative_report: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    report_reason: Mapped[str | None] = mapped_column(String(255), nullable=True)

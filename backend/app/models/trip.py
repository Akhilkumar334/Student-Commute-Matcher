"""Trip and ride request ORM models."""

from __future__ import annotations

import uuid
from datetime import datetime
from decimal import Decimal
from enum import StrEnum

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, Numeric, String, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, JSONType, UUIDTimestampMixin


class TripStatus(StrEnum):
    """Lifecycle status of a driver's commute trip."""

    UPCOMING = "upcoming"
    ACTIVE = "active"
    COMPLETED = "completed"
    CANCELLED = "cancelled"


class RequestStatus(StrEnum):
    """Lifecycle status of a passenger's seat request."""

    REQUESTED = "requested"
    CONFIRMED = "confirmed"
    DECLINED = "declined"
    CANCELLED = "cancelled"
    REASSIGNED = "reassigned"
    COMPLETED = "completed"


class Trip(UUIDTimestampMixin, Base):
    """Commute trip offered by a student driver."""

    __tablename__ = "trips"

    driver_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    vehicle_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid,
        ForeignKey("vehicles.id", ondelete="SET NULL"),
        nullable=True,
    )
    origin_name: Mapped[str] = mapped_column(String(120), nullable=False)
    origin_landmark: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    origin_lat: Mapped[float] = mapped_column(Float, default=32.1109, nullable=False)
    origin_lng: Mapped[float] = mapped_column(Float, default=76.5363, nullable=False)
    destination_name: Mapped[str] = mapped_column(String(120), nullable=False)
    destination_gate: Mapped[str] = mapped_column(String(120), default="Main Gate", nullable=False)
    dest_lat: Mapped[float] = mapped_column(Float, default=32.1850, nullable=False)
    dest_lng: Mapped[float] = mapped_column(Float, default=76.3950, nullable=False)
    route_waypoints: Mapped[list[dict[str, float | str]]] = mapped_column(
        JSONType,
        default=list,
        nullable=False,
    )
    departure_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True, nullable=False)
    total_seats: Mapped[int] = mapped_column(Integer, nullable=False)
    available_seats: Mapped[int] = mapped_column(Integer, nullable=False)
    max_detour_km: Mapped[float] = mapped_column(Float, default=2.0, nullable=False)
    pickup_flexibility_min: Mapped[int] = mapped_column(Integer, default=10, nullable=False)
    has_ac: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    vehicle_type: Mapped[str] = mapped_column(String(16), default="car", nullable=False)
    estimated_distance_km: Mapped[float] = mapped_column(Float, default=16.5, nullable=False)
    estimated_saving_inr: Mapped[Decimal] = mapped_column(
        Numeric(10, 2),
        default=Decimal("42.00"),
        nullable=False,
    )
    estimated_co2_kg: Mapped[float] = mapped_column(Float, default=2.4, nullable=False)
    status: Mapped[str] = mapped_column(
        String(24),
        default=TripStatus.UPCOMING.value,
        index=True,
        nullable=False,
    )

    driver = relationship("User", foreign_keys=[driver_id], lazy="joined")
    ride_requests: Mapped[list[RideRequest]] = relationship(
        back_populates="trip",
        foreign_keys="RideRequest.trip_id",
        cascade="all, delete-orphan",
    )


class RideRequest(UUIDTimestampMixin, Base):
    """Passenger request or confirmed booking on a trip."""

    __tablename__ = "ride_requests"

    trip_id: Mapped[uuid.UUID] = mapped_column(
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
    pickup_name: Mapped[str] = mapped_column(String(120), nullable=False)
    pickup_lat: Mapped[float] = mapped_column(Float, default=32.1109, nullable=False)
    pickup_lng: Mapped[float] = mapped_column(Float, default=76.5363, nullable=False)
    dropoff_name: Mapped[str] = mapped_column(String(120), default="RBU Campus", nullable=False)
    match_score: Mapped[int] = mapped_column(Integer, default=90, nullable=False)
    route_overlap_pct: Mapped[int] = mapped_column(Integer, default=92, nullable=False)
    time_compatibility_pct: Mapped[int] = mapped_column(Integer, default=88, nullable=False)
    detour_km: Mapped[float] = mapped_column(Float, default=1.0, nullable=False)
    estimated_saving_inr: Mapped[Decimal] = mapped_column(
        Numeric(10, 2),
        default=Decimal("42.00"),
        nullable=False,
    )
    status: Mapped[str] = mapped_column(
        String(24),
        default=RequestStatus.REQUESTED.value,
        index=True,
        nullable=False,
    )
    reassigned_from_trip_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid,
        ForeignKey("trips.id", ondelete="SET NULL"),
        nullable=True,
    )

    trip: Mapped[Trip] = relationship(
        back_populates="ride_requests",
        foreign_keys=[trip_id],
    )
    passenger = relationship("User", foreign_keys=[passenger_id], lazy="joined")

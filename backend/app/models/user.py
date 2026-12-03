"""User, vehicle, and commute preference ORM models."""

from __future__ import annotations

import uuid
from datetime import time

from sqlalchemy import Boolean, Float, ForeignKey, Integer, String, Time, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, UUIDTimestampMixin


class User(UUIDTimestampMixin, Base):
    """Student commuter account linked to Firebase Authentication."""

    __tablename__ = "users"

    firebase_uid: Mapped[str | None] = mapped_column(String(128), unique=True, index=True, nullable=True)
    full_name: Mapped[str] = mapped_column(String(120), nullable=False)
    initials: Mapped[str] = mapped_column(String(8), nullable=False)
    email: Mapped[str | None] = mapped_column(String(255), unique=True, index=True, nullable=True)
    phone: Mapped[str | None] = mapped_column(String(32), unique=True, index=True, nullable=True)
    campus_name: Mapped[str] = mapped_column(String(120), default="RBU Campus", nullable=False)
    home_area: Mapped[str] = mapped_column(String(120), default="Palampur", nullable=False)
    is_verified: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    auth_provider: Mapped[str] = mapped_column(String(32), default="google", nullable=False)
    avatar_tone: Mapped[str] = mapped_column(String(16), default="green", nullable=False)
    shared_trips_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    fcm_token: Mapped[str | None] = mapped_column(String(255), nullable=True)

    # Extended personal details
    department: Mapped[str | None] = mapped_column(String(120), nullable=True)
    academic_year: Mapped[str | None] = mapped_column(String(40), nullable=True)
    bio: Mapped[str | None] = mapped_column(String(280), nullable=True)
    profession: Mapped[str] = mapped_column(String(32), default="student", nullable=False)
    role: Mapped[str] = mapped_column(String(24), default="user", nullable=False)

    # Student verification
    student_id_number: Mapped[str | None] = mapped_column(String(64), nullable=True)
    student_id_image_path: Mapped[str | None] = mapped_column(String(255), nullable=True)
    student_verification_status: Mapped[str] = mapped_column(String(24), default="unverified", nullable=False)
    student_rejection_reason: Mapped[str | None] = mapped_column(String(255), nullable=True)

    # Driver verification
    driving_license_number: Mapped[str | None] = mapped_column(String(64), nullable=True)
    driver_license_image_path: Mapped[str | None] = mapped_column(String(255), nullable=True)
    vehicle_rc_image_path: Mapped[str | None] = mapped_column(String(255), nullable=True)
    driver_verification_status: Mapped[str] = mapped_column(String(24), default="unverified", nullable=False)
    driver_rejection_reason: Mapped[str | None] = mapped_column(String(255), nullable=True)

    # Driver moderation & ratings
    is_suspended: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_banned: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    suspension_reason: Mapped[str | None] = mapped_column(String(255), nullable=True)
    negative_report_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    rating_avg: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    rating_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    vehicles: Mapped[list[Vehicle]] = relationship(
        back_populates="owner",
        cascade="all, delete-orphan",
    )
    commute_preference: Mapped[CommutePreference | None] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
        uselist=False,
    )


class Vehicle(UUIDTimestampMixin, Base):
    """Vehicle registered by a student offering rides."""

    __tablename__ = "vehicles"

    owner_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    vehicle_type: Mapped[str] = mapped_column(String(16), default="car", nullable=False)
    label: Mapped[str] = mapped_column(String(120), nullable=False)
    registration_number: Mapped[str | None] = mapped_column(String(40), nullable=True)
    total_passenger_capacity: Mapped[int] = mapped_column(Integer, default=3, nullable=False)
    has_ac: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_default: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    owner: Mapped[User] = relationship(back_populates="vehicles")


class CommutePreference(UUIDTimestampMixin, Base):
    """Default daily commute corridor and matching bounds for a student."""

    __tablename__ = "commute_preferences"

    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("users.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
    )
    default_origin: Mapped[str] = mapped_column(String(120), default="Palampur", nullable=False)
    origin_landmark: Mapped[str] = mapped_column(String(120), default="Near Neugal Café", nullable=False)
    origin_lat: Mapped[float] = mapped_column(Float, default=32.1109, nullable=False)
    origin_lng: Mapped[float] = mapped_column(Float, default=76.5363, nullable=False)
    default_destination: Mapped[str] = mapped_column(String(120), default="RBU Campus", nullable=False)
    dest_gate: Mapped[str] = mapped_column(String(120), default="Main Gate", nullable=False)
    dest_lat: Mapped[float] = mapped_column(Float, default=32.1850, nullable=False)
    dest_lng: Mapped[float] = mapped_column(Float, default=76.3950, nullable=False)
    default_departure_time: Mapped[time] = mapped_column(Time, default=time(8, 0), nullable=False)
    max_detour_km: Mapped[float] = mapped_column(Float, default=2.0, nullable=False)
    pickup_flexibility_min: Mapped[int] = mapped_column(Integer, default=10, nullable=False)

    user: Mapped[User] = relationship(back_populates="commute_preference")

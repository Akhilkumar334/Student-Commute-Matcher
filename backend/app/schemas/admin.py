"""Pydantic schemas for Admin Dashboard overview, ride management, bookings, and feedback."""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, Field


class AdminActivityItem(BaseModel):
    id: str
    kind: str
    title: str
    subtitle: str
    timestamp: datetime


class AdminOverviewOut(BaseModel):
    total_users: int
    pending_verifications: int
    verified_drivers: int
    flagged_drivers: int
    suspended_or_banned: int
    total_trips: int
    upcoming_trips: int
    active_trips: int
    completed_trips: int
    cancelled_trips: int
    total_bookings: int
    confirmed_bookings: int
    pending_bookings: int
    total_feedbacks: int
    negative_reports: int
    average_rating: float
    total_fare_volume_inr: Decimal
    total_wallet_security_inr: Decimal = Decimal("0.00")
    total_convenience_fees_inr: Decimal = Decimal("0.00")
    recent_activities: list[AdminActivityItem] = Field(default_factory=list)


class AdminTripOut(BaseModel):
    id: str
    driver_id: str
    driver_name: str
    driver_email: str | None = None
    driver_verified: bool
    origin_name: str
    destination_name: str
    departure_at: datetime
    vehicle_type: str
    total_seats: int
    available_seats: int
    fare_inr: Decimal
    has_ac: bool
    status: str
    bookings_count: int = 0
    created_at: datetime


class AdminTripUpdate(BaseModel):
    origin_name: str | None = Field(default=None, min_length=2, max_length=120)
    destination_name: str | None = Field(default=None, min_length=2, max_length=120)
    fare_inr: Decimal | None = Field(default=None, ge=0, le=5000)
    total_seats: int | None = Field(default=None, ge=1, le=6)
    available_seats: int | None = Field(default=None, ge=0, le=6)
    status: str | None = Field(default=None, pattern="^(upcoming|active|completed|cancelled)$")


class AdminBookingOut(BaseModel):
    id: str
    trip_id: str
    passenger_id: str
    passenger_name: str
    passenger_email: str | None = None
    driver_id: str
    driver_name: str
    origin_name: str
    destination_name: str
    pickup_name: str
    dropoff_name: str
    seats_requested: int
    fare_inr: Decimal
    total_fare_inr: Decimal
    status: str
    trip_status: str
    created_at: datetime


class AdminBookingUpdate(BaseModel):
    status: str = Field(pattern="^(requested|confirmed|declined|cancelled|completed)$")


class AdminFeedbackItemOut(BaseModel):
    id: str
    trip_id: str
    driver_id: str
    driver_name: str
    driver_negative_reports: int
    driver_is_suspended: bool
    driver_is_banned: bool
    passenger_id: str
    passenger_name: str
    passenger_initials: str
    rating: int
    comment: str
    is_negative_report: bool
    report_reason: str | None = None
    created_at: datetime

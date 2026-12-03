"""Pydantic schemas for matching, trips, and ride requests."""

from __future__ import annotations

import uuid
from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field


class DriverSummary(BaseModel):
    id: uuid.UUID
    full_name: str
    initials: str
    campus_name: str
    is_verified: bool
    avatar_tone: str
    shared_trips_count: int


class MatchCardOut(BaseModel):
    trip_id: uuid.UUID
    driver: DriverSummary
    origin_name: str
    destination_name: str
    departure_at: datetime
    departure_label: str
    match_score: int
    route_overlap_pct: int
    time_compatibility_pct: int
    time_diff_minutes: int
    detour_km: float
    available_seats: int
    total_seats: int
    has_ac: bool
    vehicle_type: str
    estimated_saving_inr: Decimal
    explanation: str


class TripCreate(BaseModel):
    origin_name: str = Field(min_length=2, max_length=120)
    origin_landmark: str = Field(default="", max_length=120)
    origin_lat: float = 32.1109
    origin_lng: float = 76.5363
    destination_name: str = Field(min_length=2, max_length=120)
    destination_gate: str = Field(default="Main Gate", max_length=120)
    dest_lat: float = 32.1850
    dest_lng: float = 76.3950
    departure_at: datetime
    vehicle_type: str = Field(default="car", pattern="^(car|bike)$")
    total_seats: int = Field(ge=1, le=6)
    max_detour_km: float = Field(default=2.0, ge=0.0, le=15.0)
    pickup_flexibility_min: int = Field(default=10, ge=0, le=60)
    has_ac: bool = True


class PassengerChip(BaseModel):
    id: uuid.UUID
    full_name: str
    initials: str
    status: str


class RideRequestCreate(BaseModel):
    trip_id: uuid.UUID
    pickup_name: str = Field(default="Palampur", max_length=120)
    pickup_lat: float = 32.1109
    pickup_lng: float = 76.5363
    dropoff_name: str = Field(default="RBU Campus", max_length=120)


class RideRequestOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    trip_id: uuid.UUID
    passenger_id: uuid.UUID
    pickup_name: str
    dropoff_name: str
    match_score: int
    route_overlap_pct: int
    time_compatibility_pct: int
    detour_km: float
    estimated_saving_inr: Decimal
    status: str
    reassigned_from_trip_id: uuid.UUID | None = None
    created_at: datetime


class TripTimelineItem(BaseModel):
    id: uuid.UUID
    role: str  # "driver" | "passenger"
    driver: DriverSummary
    origin_name: str
    origin_landmark: str
    destination_name: str
    destination_gate: str
    departure_at: datetime
    total_seats: int
    available_seats: int
    vehicle_type: str
    has_ac: bool
    status: str
    request_id: uuid.UUID | None = None
    request_status: str | None = None
    match_score: int | None = None
    estimated_saving_inr: Decimal
    estimated_co2_kg: float
    passengers: list[PassengerChip] = Field(default_factory=list)


class TripsListResponse(BaseModel):
    upcoming: list[TripTimelineItem]
    active: list[TripTimelineItem]
    completed: list[TripTimelineItem]
    cancelled: list[TripTimelineItem]


class IncomingRideRequestItem(BaseModel):
    id: uuid.UUID
    trip_id: uuid.UUID
    requester_name: str
    requester_initials: str
    requester_tone: str
    campus_name: str
    shared_trips_count: int
    pickup_name: str
    detour_km: float
    route_overlap_pct: int
    match_score: int
    seats_requested: int = 1
    status: str
    estimated_saving_inr: Decimal
    created_at: datetime


class IncomingRequestsResponse(BaseModel):
    offered_rides: list[TripTimelineItem]
    requests: list[IncomingRideRequestItem]

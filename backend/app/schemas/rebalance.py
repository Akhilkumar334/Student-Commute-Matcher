"""Pydantic schemas for disruption rebalancing and notifications."""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict


class RebalanceCandidate(BaseModel):
    trip_id: str
    driver_name: str
    driver_initials: str
    avatar_tone: str
    vehicle_type: str
    departure_at: datetime
    departure_label: str
    available_seats: int
    match_score: int
    detour_km: float


class RebalanceEventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    cancelled_trip_id: str
    passenger_id: str
    selected_trip_id: str | None = None
    candidates: list[RebalanceCandidate]
    total_affected_passengers: int
    reassigned_passengers: int
    status: str
    created_at: datetime


class RebalanceAcceptRequest(BaseModel):
    selected_trip_id: str


class NotificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    kind: str
    title: str
    body: str
    payload: dict
    is_read: bool
    created_at: datetime

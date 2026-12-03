"""Pydantic schemas for users, vehicles, and commute preferences."""

from __future__ import annotations

import uuid
from datetime import time

from pydantic import BaseModel, ConfigDict, Field


class VehicleOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    vehicle_type: str
    label: str
    total_passenger_capacity: int
    has_ac: bool
    is_default: bool


class VehicleCreate(BaseModel):
    vehicle_type: str = Field(pattern="^(car|bike)$")
    label: str = Field(min_length=2, max_length=120)
    total_passenger_capacity: int = Field(ge=1, le=6)
    has_ac: bool = True
    is_default: bool = True


class CommutePreferenceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    default_origin: str
    origin_landmark: str
    origin_lat: float
    origin_lng: float
    default_destination: str
    dest_gate: str
    dest_lat: float
    dest_lng: float
    default_departure_time: time
    max_detour_km: float
    pickup_flexibility_min: int


class CommutePreferenceUpdate(BaseModel):
    default_origin: str = Field(min_length=2, max_length=120)
    origin_landmark: str = Field(default="", max_length=120)
    origin_lat: float = 32.1109
    origin_lng: float = 76.5363
    default_destination: str = Field(min_length=2, max_length=120)
    dest_gate: str = Field(default="Main Gate", max_length=120)
    dest_lat: float = 32.1850
    dest_lng: float = 76.3950
    default_departure_time: time = time(8, 0)
    max_detour_km: float = Field(default=2.0, ge=0.0, le=15.0)
    pickup_flexibility_min: int = Field(default=10, ge=0, le=60)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    firebase_uid: str | None = None
    full_name: str
    initials: str
    email: str | None = None
    phone: str | None = None
    campus_name: str
    home_area: str
    is_verified: bool
    auth_provider: str
    avatar_tone: str
    shared_trips_count: int
    commute_preference: CommutePreferenceOut | None = None
    vehicles: list[VehicleOut] = Field(default_factory=list)


class UserUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    campus_name: str | None = Field(default=None, min_length=2, max_length=120)
    home_area: str | None = Field(default=None, min_length=2, max_length=120)
    fcm_token: str | None = Field(default=None, max_length=255)


class AuthSessionRequest(BaseModel):
    full_name: str | None = None
    campus_name: str | None = None
    home_area: str | None = None

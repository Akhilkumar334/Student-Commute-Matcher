"""Pydantic schemas for ride feedback, ratings, and driver public profiles."""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.user import VehicleOut


class FeedbackCreate(BaseModel):
    trip_id: str
    rating: int = Field(ge=1, le=5)
    comment: str = Field(default="", max_length=500)
    is_negative_report: bool = False
    report_reason: str | None = Field(default=None, max_length=255)


class FeedbackOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    trip_id: str
    driver_id: str
    passenger_id: str
    passenger_name: str = "Student"
    passenger_initials: str = "ST"
    rating: int
    comment: str
    is_negative_report: bool
    report_reason: str | None = None
    created_at: datetime


class DriverProfileOut(BaseModel):
    id: str
    full_name: str
    initials: str
    email: str | None = None
    phone: str | None = None
    bio: str | None = None
    profession: str = "student"
    campus_name: str
    department: str | None = None
    academic_year: str | None = None
    student_verification_status: str
    driver_verification_status: str
    is_suspended: bool
    is_banned: bool
    rating_avg: float
    rating_count: int
    negative_report_count: int
    shared_trips_count: int
    completed_rides_count: int = 0
    vehicles: list[VehicleOut] = Field(default_factory=list)
    feedbacks: list[FeedbackOut] = Field(default_factory=list)

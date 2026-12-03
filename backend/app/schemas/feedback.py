"""Pydantic schemas for ride feedback, ratings, and driver public profiles."""

from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class FeedbackCreate(BaseModel):
    trip_id: uuid.UUID
    rating: int = Field(ge=1, le=5)
    comment: str = Field(default="", max_length=500)
    is_negative_report: bool = False
    report_reason: str | None = Field(default=None, max_length=255)


class FeedbackOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    trip_id: uuid.UUID
    driver_id: uuid.UUID
    passenger_id: uuid.UUID
    passenger_name: str = "Student"
    passenger_initials: str = "ST"
    rating: int
    comment: str
    is_negative_report: bool
    report_reason: str | None = None
    created_at: datetime


class DriverProfileOut(BaseModel):
    id: uuid.UUID
    full_name: str
    initials: str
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
    feedbacks: list[FeedbackOut] = Field(default_factory=list)

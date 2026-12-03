"""Pydantic schemas for Home dashboard and Impact analytics."""

from __future__ import annotations

from datetime import time
from decimal import Decimal

from pydantic import BaseModel

from app.schemas.trip import MatchCardOut


class QuickImpactOut(BaseModel):
    saved_today_inr: Decimal
    co2_avoided_kg: float
    shared_seats: int
    top_percentile: int


class HomeDashboardOut(BaseModel):
    greeting_name: str
    origin_name: str
    origin_landmark: str
    destination_name: str
    destination_gate: str
    departure_time: time
    top_match: MatchCardOut | None = None
    quick_impact: QuickImpactOut
    unread_notifications: int


class WeeklySavingPoint(BaseModel):
    label: str
    amount_inr: Decimal
    height_pct: int


class ImpactSummaryOut(BaseModel):
    total_saved_inr: Decimal
    month_delta_pct: int
    this_week_saved_inr: Decimal
    shared_trips_total: int
    shared_trips_month: int
    co2_avoided_kg: float
    planted_trees_equiv: int
    shared_seats_total: int
    seat_utilization_pct: int
    distance_avoided_km: float
    weekly_series: list[WeeklySavingPoint]


class CommunityImpactOut(BaseModel):
    campus_name: str
    total_saved_inr: Decimal
    shared_trips: int
    co2_avoided_kg: float

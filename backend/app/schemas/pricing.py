"""Pydantic schemas for dynamic Bike vs. Car per-km pricing by distance, terrain, and weather."""

from __future__ import annotations

from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field

from app.core.constants import (
    DEFAULT_DEST_LAT,
    DEFAULT_DEST_LNG,
    DEFAULT_ORIGIN_LAT,
    DEFAULT_ORIGIN_LNG,
)

TerrainType = Literal["plain", "semi_hilly", "hilly", "steep_mountain"]
WeatherCondition = Literal["clear", "cloudy", "fog", "rain", "heavy_rain"]
DistanceTier = Literal["short", "medium", "long"]


class PricingQuoteRequest(BaseModel):
    origin_lat: float = DEFAULT_ORIGIN_LAT
    origin_lng: float = DEFAULT_ORIGIN_LNG
    dest_lat: float = DEFAULT_DEST_LAT
    dest_lng: float = DEFAULT_DEST_LNG
    vehicle_type: Literal["car", "bike"] = "car"
    has_ac: bool = True
    terrain_override: TerrainType | None = None
    weather_override: WeatherCondition | None = None


class PricingBreakdownOut(BaseModel):
    vehicle_type: Literal["car", "bike"]
    distance_km: float = Field(ge=0.0)
    distance_tier: DistanceTier
    base_fare_inr: Decimal
    per_km_rate_inr: Decimal
    ac_surcharge_inr: Decimal = Decimal("0.00")
    terrain_type: TerrainType
    terrain_multiplier: Decimal
    weather_condition: WeatherCondition
    weather_multiplier: Decimal
    weather_source: Literal["live", "selected", "fallback"]
    recommended_fare_inr: Decimal
    min_allowed_fare_inr: Decimal
    max_allowed_fare_inr: Decimal
    formula_summary: str

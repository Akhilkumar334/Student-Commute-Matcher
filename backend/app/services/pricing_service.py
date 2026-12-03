"""Dynamic pricing engine: Bike vs. Car per-km fare by distance, terrain, and weather."""

from __future__ import annotations

import os
import time
from decimal import Decimal, ROUND_HALF_UP
from typing import Literal

import httpx

from app.schemas.pricing import (
    DistanceTier,
    PricingBreakdownOut,
    PricingQuoteRequest,
    TerrainType,
    WeatherCondition,
)
from app.services.matching_service import haversine_km

TERRAIN_MULTIPLIERS: dict[TerrainType, Decimal] = {
    "plain": Decimal("1.00"),
    "semi_hilly": Decimal("1.15"),
    "hilly": Decimal("1.30"),
    "steep_mountain": Decimal("1.45"),
}

WEATHER_MULTIPLIERS: dict[WeatherCondition, Decimal] = {
    "clear": Decimal("1.00"),
    "cloudy": Decimal("1.05"),
    "fog": Decimal("1.20"),
    "rain": Decimal("1.25"),
    "heavy_rain": Decimal("1.40"),
}

BASE_FLAGFALL_INR: dict[Literal["car", "bike"], Decimal] = {
    "bike": Decimal("10.00"),
    "car": Decimal("20.00"),
}

PER_KM_RATES_INR: dict[Literal["car", "bike"], dict[DistanceTier, Decimal]] = {
    "bike": {
        "short": Decimal("7.00"),
        "medium": Decimal("6.00"),
        "long": Decimal("5.25"),
    },
    "car": {
        "short": Decimal("10.00"),
        "medium": Decimal("8.50"),
        "long": Decimal("7.25"),
    },
}

MIN_VEHICLE_FARE_INR: dict[Literal["car", "bike"], Decimal] = {
    "bike": Decimal("15.00"),
    "car": Decimal("25.00"),
}

AC_SURCHARGE_PER_KM = Decimal("1.00")

# Simple process-local cache: {(lat_2dp, lng_2dp): (fetched_monotonic_s, condition)}
_WEATHER_CACHE: dict[tuple[float, float], tuple[float, WeatherCondition]] = {}
_WEATHER_TTL_SECONDS = 600.0


def _quantize_money(val: Decimal) -> Decimal:
    return val.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def _round_to_nearest_5(val: Decimal, minimum: Decimal) -> Decimal:
    multiples = (val / Decimal("5")).quantize(Decimal("1"), rounding=ROUND_HALF_UP)
    rounded = multiples * Decimal("5")
    return _quantize_money(max(minimum, rounded))


def detect_terrain(
    origin_lat: float,
    origin_lng: float,
    dest_lat: float,
    dest_lng: float,
) -> TerrainType:
    """Infer route terrain classification from Kangra/Himachal coordinate zones and distance."""
    mid_lat = (origin_lat + dest_lat) / 2.0
    mid_lng = (origin_lng + dest_lng) / 2.0
    straight_km = haversine_km(origin_lat, origin_lng, dest_lat, dest_lng)

    # Higher Dhauladhar / McLeodGanj / Triund ridge corridor
    if 32.22 <= mid_lat <= 32.50 and 76.25 <= mid_lng <= 76.45:
        return "steep_mountain"
    # Upper Palampur / Baijnath / Kangra hill corridors
    if 32.115 <= mid_lat <= 32.35 and 76.46 <= mid_lng <= 76.85:
        return "hilly"
    # Kangra foothills / campus belt
    if 32.00 <= mid_lat <= 32.30 and 76.10 <= mid_lng <= 76.85:
        return "hilly" if straight_km > 18.0 else "semi_hilly"
    return "plain"


def _map_wmo_code_to_condition(code: int) -> WeatherCondition:
    if code in (0, 1):
        return "clear"
    if code in (2, 3):
        return "cloudy"
    if code in (45, 48):
        return "fog"
    if code in (51, 53, 55, 56, 57, 61, 63, 71, 73, 80, 81):
        return "rain"
    if code >= 65:
        return "heavy_rain"
    return "clear"


async def resolve_weather(
    lat: float,
    lng: float,
    override: WeatherCondition | None = None,
) -> tuple[WeatherCondition, Literal["live", "selected", "fallback"]]:
    """Return weather condition from override or Open-Meteo current WMO code with fast fallback."""
    if override is not None:
        return override, "selected"

    if os.environ.get("PYTEST_CURRENT_TEST"):
        return "clear", "fallback"

    key = (round(lat, 2), round(lng, 2))
    cached = _WEATHER_CACHE.get(key)
    now = time.monotonic()
    if cached and (now - cached[0]) < _WEATHER_TTL_SECONDS:
        return cached[1], "live"

    try:
        async with httpx.AsyncClient(timeout=1.2) as client:
            resp = await client.get(
                "https://api.open-meteo.com/v1/forecast",
                params={"latitude": lat, "longitude": lng, "current": "weather_code"},
            )
            if resp.status_code == 200:
                data = resp.json()
                code = int(data.get("current", {}).get("weather_code", 0))
                condition = _map_wmo_code_to_condition(code)
                _WEATHER_CACHE[key] = (now, condition)
                return condition, "live"
    except Exception:
        pass

    return "clear", "fallback"


def calculate_pricing_breakdown(
    *,
    origin_lat: float,
    origin_lng: float,
    dest_lat: float,
    dest_lng: float,
    vehicle_type: Literal["car", "bike"],
    has_ac: bool,
    terrain_override: TerrainType | None = None,
    weather_condition: WeatherCondition = "clear",
    weather_source: Literal["live", "selected", "fallback"] = "fallback",
) -> PricingBreakdownOut:
    """Compute itemized per-seat recommended fare and +/-20% bounds for bike or car."""
    terrain: TerrainType = terrain_override or detect_terrain(
        origin_lat, origin_lng, dest_lat, dest_lng
    )
    road_factor = 1.15 if terrain == "plain" else 1.25
    raw_km = haversine_km(origin_lat, origin_lng, dest_lat, dest_lng) * road_factor
    distance_km = round(max(2.0, raw_km), 1)

    if distance_km <= 5.0:
        tier: DistanceTier = "short"
    elif distance_km <= 20.0:
        tier = "medium"
    else:
        tier = "long"

    base_fare = BASE_FLAGFALL_INR[vehicle_type]
    per_km_rate = PER_KM_RATES_INR[vehicle_type][tier]
    dist_dec = Decimal(str(distance_km))

    ac_surcharge = (
        _quantize_money(dist_dec * AC_SURCHARGE_PER_KM)
        if vehicle_type == "car" and has_ac
        else Decimal("0.00")
    )

    terrain_mult = TERRAIN_MULTIPLIERS[terrain]
    weather_mult = WEATHER_MULTIPLIERS[weather_condition]

    subtotal = base_fare + (dist_dec * per_km_rate) + ac_surcharge
    raw_total = subtotal * terrain_mult * weather_mult

    minimum_floor = MIN_VEHICLE_FARE_INR[vehicle_type]
    recommended = _round_to_nearest_5(raw_total, minimum_floor)
    min_allowed = _round_to_nearest_5(recommended * Decimal("0.80"), Decimal("10.00"))
    max_allowed = _round_to_nearest_5(recommended * Decimal("1.20"), recommended)

    vehicle_label = "Bike" if vehicle_type == "bike" else ("Car (AC)" if has_ac else "Car")
    summary = (
        f"{vehicle_label}: ₹{base_fare} base + {distance_km} km x ₹{per_km_rate}/km"
        + (f" + ₹{ac_surcharge} AC" if ac_surcharge > 0 else "")
        + f" x {terrain_mult} ({terrain.replace('_', ' ')}) x {weather_mult} ({weather_condition.replace('_', ' ')})"
    )

    return PricingBreakdownOut(
        vehicle_type=vehicle_type,
        distance_km=distance_km,
        distance_tier=tier,
        base_fare_inr=base_fare,
        per_km_rate_inr=per_km_rate,
        ac_surcharge_inr=ac_surcharge,
        terrain_type=terrain,
        terrain_multiplier=terrain_mult,
        weather_condition=weather_condition,
        weather_multiplier=weather_mult,
        weather_source=weather_source,
        recommended_fare_inr=recommended,
        min_allowed_fare_inr=min_allowed,
        max_allowed_fare_inr=max_allowed,
        formula_summary=summary,
    )


async def get_pricing_quote(payload: PricingQuoteRequest) -> PricingBreakdownOut:
    """Resolve live/selected weather and compute full pricing breakdown."""
    mid_lat = (payload.origin_lat + payload.dest_lat) / 2.0
    mid_lng = (payload.origin_lng + payload.dest_lng) / 2.0
    weather, weather_source = await resolve_weather(
        mid_lat, mid_lng, payload.weather_override
    )
    return calculate_pricing_breakdown(
        origin_lat=payload.origin_lat,
        origin_lng=payload.origin_lng,
        dest_lat=payload.dest_lat,
        dest_lng=payload.dest_lng,
        vehicle_type=payload.vehicle_type,
        has_ac=payload.has_ac if payload.vehicle_type == "car" else False,
        terrain_override=payload.terrain_override,
        weather_condition=weather,
        weather_source=weather_source,
    )

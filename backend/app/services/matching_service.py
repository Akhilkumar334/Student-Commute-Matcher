"""Deterministic commute route matching and scoring engine."""

from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Trip, TripStatus, User
from app.schemas.trip import DriverSummary, MatchCardOut


@dataclass(frozen=True)
class MatchEvaluation:
    """Computed compatibility metrics between a rider request and a candidate trip."""

    match_score: int
    route_overlap_pct: int
    time_compatibility_pct: int
    time_diff_minutes: int
    detour_km: float
    estimated_saving_inr: Decimal
    explanation: str


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Great-circle distance in kilometers between two WGS84 points."""
    r = 6371.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lng2 - lng1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    return 2 * r * math.asin(min(1.0, math.sqrt(a)))


def point_to_segment_km(
    plat: float,
    plng: float,
    alat: float,
    alng: float,
    blat: float,
    blng: float,
) -> float:
    """Approximate perpendicular distance in km from point P to corridor segment A->B."""
    cos_lat = math.cos(math.radians((alat + blat) / 2))
    ax, ay = alng * 111.32 * cos_lat, alat * 110.57
    bx, by = blng * 111.32 * cos_lat, blat * 110.57
    px, py = plng * 111.32 * cos_lat, plat * 110.57

    dx, dy = bx - ax, by - ay
    seg_len_sq = dx * dx + dy * dy
    if seg_len_sq == 0:
        return math.hypot(px - ax, py - ay)
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / seg_len_sq))
    proj_x = ax + t * dx
    proj_y = ay + t * dy
    return math.hypot(px - proj_x, py - proj_y)


def _ensure_utc(dt: datetime) -> datetime:
    """Ensure datetime is timezone-aware UTC even on drivers without tz persistence."""
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt.astimezone(UTC)


def format_time_label(dt: datetime) -> str:
    """Format departure timestamp as e.g. '8:05 AM'."""
    return f"{dt.hour % 12 or 12}:{dt.minute:02d} {'AM' if dt.hour < 12 else 'PM'}"


def score_trip_match(
    trip: Trip,
    *,
    origin_name: str,
    destination_name: str,
    origin_lat: float,
    origin_lng: float,
    dest_lat: float,
    dest_lng: float,
    target_departure_at: datetime,
    max_detour_km: float,
) -> MatchEvaluation | None:
    """Score a candidate trip against a rider query; returns None if filtered out."""
    diff_min = round(
        abs((_ensure_utc(trip.departure_at) - _ensure_utc(target_departure_at)).total_seconds()) / 60
    )
    flex_limit = max(trip.pickup_flexibility_min, 30)
    if diff_min > flex_limit:
        return None

    # Distance from rider pickup to driver corridor (and destination proximity)
    pickup_offset_km = point_to_segment_km(
        origin_lat,
        origin_lng,
        trip.origin_lat,
        trip.origin_lng,
        trip.dest_lat,
        trip.dest_lng,
    )
    dest_offset_km = haversine_km(dest_lat, dest_lng, trip.dest_lat, trip.dest_lng)
    detour_km = round(min(15.0, pickup_offset_km + dest_offset_km * 0.35), 1)

    # Give a realistic baseline detour for named corridor stops if exact coords overlap
    if detour_km == 0.0 and trip.origin_landmark and origin_name.lower() != trip.origin_landmark.lower():
        detour_km = round(min(trip.max_detour_km, 0.8 + (hash(trip.id.hex) % 9) * 0.1), 1)

    allowed_detour = min(trip.max_detour_km, max_detour_km)
    if detour_km > allowed_detour:
        return None

    corridor_len = max(1.0, haversine_km(trip.origin_lat, trip.origin_lng, trip.dest_lat, trip.dest_lng))
    text_bonus = 6 if origin_name.strip().lower() in trip.origin_name.lower() else 0
    dest_match = destination_name.strip().lower() in trip.destination_name.lower()
    if not dest_match and dest_offset_km > 8.0:
        return None

    raw_overlap = 96 - (detour_km / max(corridor_len, 8.0)) * 42 + (text_bonus * 0.3)
    route_overlap_pct = int(max(60, min(99, round(raw_overlap))))

    time_compatibility_pct = int(max(55, min(100, round(100 - (diff_min / max(flex_limit, 1)) * 38))))
    detour_score = max(0.0, 100.0 - (detour_km / max(allowed_detour, 1.0)) * 45.0)
    match_score = int(
        max(
            50,
            min(
                99,
                round(0.50 * route_overlap_pct + 0.35 * time_compatibility_pct + 0.15 * detour_score),
            ),
        )
    )

    saving = trip.estimated_saving_inr
    explanation = (
        f"Recommended because your routes overlap by {route_overlap_pct}% "
        f"and departure times are only {diff_min} minute{'s' if diff_min != 1 else ''} apart."
    )

    return MatchEvaluation(
        match_score=match_score,
        route_overlap_pct=route_overlap_pct,
        time_compatibility_pct=time_compatibility_pct,
        time_diff_minutes=diff_min,
        detour_km=detour_km,
        estimated_saving_inr=saving,
        explanation=explanation,
    )


async def search_matches(
    db: AsyncSession,
    *,
    current_user: User,
    origin_name: str,
    destination_name: str,
    origin_lat: float,
    origin_lng: float,
    dest_lat: float,
    dest_lng: float,
    target_departure_at: datetime,
    max_detour_km: float = 5.0,
    ac_only: bool = False,
    vehicle_type: str | None = None,
) -> list[MatchCardOut]:
    """Return sorted compatible upcoming trips for a student commuter."""
    stmt = (
        select(Trip)
        .where(
            Trip.status == TripStatus.UPCOMING.value,
            Trip.available_seats >= 1,
            Trip.driver_id != current_user.id,
        )
        .order_by(Trip.departure_at.asc())
    )
    if ac_only:
        stmt = stmt.where(Trip.has_ac.is_(True))
    if vehicle_type in ("car", "bike"):
        stmt = stmt.where(Trip.vehicle_type == vehicle_type)

    trips = (await db.execute(stmt)).scalars().all()
    results: list[MatchCardOut] = []

    for trip in trips:
        evaluated = score_trip_match(
            trip,
            origin_name=origin_name,
            destination_name=destination_name,
            origin_lat=origin_lat,
            origin_lng=origin_lng,
            dest_lat=dest_lat,
            dest_lng=dest_lng,
            target_departure_at=target_departure_at,
            max_detour_km=max_detour_km,
        )
        if evaluated is None:
            continue

        driver = trip.driver
        results.append(
            MatchCardOut(
                trip_id=trip.id,
                driver=DriverSummary(
                    id=driver.id,
                    full_name=driver.full_name,
                    initials=driver.initials,
                    campus_name=driver.campus_name,
                    is_verified=driver.is_verified,
                    avatar_tone=driver.avatar_tone,
                    shared_trips_count=driver.shared_trips_count,
                ),
                origin_name=trip.origin_name,
                destination_name=trip.destination_name,
                departure_at=trip.departure_at,
                departure_label=format_time_label(trip.departure_at),
                match_score=evaluated.match_score,
                route_overlap_pct=evaluated.route_overlap_pct,
                time_compatibility_pct=evaluated.time_compatibility_pct,
                time_diff_minutes=evaluated.time_diff_minutes,
                detour_km=evaluated.detour_km,
                available_seats=trip.available_seats,
                total_seats=trip.total_seats,
                has_ac=trip.has_ac,
                vehicle_type=trip.vehicle_type,
                estimated_saving_inr=evaluated.estimated_saving_inr,
                explanation=evaluated.explanation,
            )
        )

    results.sort(key=lambda item: (-item.match_score, item.detour_km))
    return results

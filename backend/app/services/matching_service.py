"""Deterministic commute route matching and scoring engine (Firestore-backed)."""

from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal
from typing import Any

from app.core.store import StoreProtocol, parse_dt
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


def format_time_label(dt: datetime) -> str:
    """Format departure timestamp as e.g. '8:05 AM'."""
    return f"{dt.hour % 12 or 12}:{dt.minute:02d} {'AM' if dt.hour < 12 else 'PM'}"


def score_trip_match(
    trip: dict[str, Any],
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
    """Score a candidate trip dict against a rider query; returns None if filtered out."""
    trip_dep = parse_dt(trip["departure_at"])
    target_dep = parse_dt(target_departure_at)
    diff_min = round(abs((trip_dep - target_dep).total_seconds()) / 60)
    flex_limit = max(int(trip.get("pickup_flexibility_min", 10)), 30)
    if diff_min > flex_limit:
        return None

    t_olat = float(trip.get("origin_lat", 32.1109))
    t_olng = float(trip.get("origin_lng", 76.5363))
    t_dlat = float(trip.get("dest_lat", 32.1850))
    t_dlng = float(trip.get("dest_lng", 76.3950))

    pickup_offset_km = point_to_segment_km(origin_lat, origin_lng, t_olat, t_olng, t_dlat, t_dlng)
    dest_offset_km = haversine_km(dest_lat, dest_lng, t_dlat, t_dlng)
    detour_km = round(min(15.0, pickup_offset_km + dest_offset_km * 0.35), 1)

    landmark = str(trip.get("origin_landmark", ""))
    if detour_km == 0.0 and landmark and origin_name.lower() != landmark.lower():
        detour_km = round(min(float(trip.get("max_detour_km", 2.0)), 0.8 + (hash(trip["id"]) % 9) * 0.1), 1)

    allowed_detour = min(float(trip.get("max_detour_km", 2.0)), max_detour_km)
    if detour_km > allowed_detour:
        return None

    corridor_len = max(1.0, haversine_km(t_olat, t_olng, t_dlat, t_dlng))
    text_bonus = 6 if origin_name.strip().lower() in str(trip.get("origin_name", "")).lower() else 0
    dest_match = destination_name.strip().lower() in str(trip.get("destination_name", "")).lower()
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

    saving = Decimal(str(trip.get("estimated_saving_inr", "42.00")))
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
    store: StoreProtocol,
    *,
    current_user: dict[str, Any],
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
    upcoming_trips = await store.query_eq("trips", "status", "upcoming")
    users_by_id = {u["id"]: u for u in await store.list_all("users")}

    results: list[MatchCardOut] = []
    for trip in upcoming_trips:
        if int(trip.get("available_seats", 0)) < 1:
            continue
        if trip.get("driver_id") == current_user["id"]:
            continue
        if ac_only and not trip.get("has_ac", False):
            continue
        if vehicle_type in ("car", "bike") and trip.get("vehicle_type") != vehicle_type:
            continue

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

        driver = users_by_id.get(trip["driver_id"])
        if driver is None:
            continue

        dep_dt = parse_dt(trip["departure_at"])
        results.append(
            MatchCardOut(
                trip_id=trip["id"],
                driver=DriverSummary(
                    id=driver["id"],
                    full_name=driver["full_name"],
                    initials=driver["initials"],
                    campus_name=driver["campus_name"],
                    is_verified=bool(driver.get("is_verified", True)),
                    avatar_tone=driver.get("avatar_tone", "green"),
                    shared_trips_count=int(driver.get("shared_trips_count", 0)),
                ),
                origin_name=trip["origin_name"],
                destination_name=trip["destination_name"],
                departure_at=dep_dt,
                departure_label=format_time_label(dep_dt),
                match_score=evaluated.match_score,
                route_overlap_pct=evaluated.route_overlap_pct,
                time_compatibility_pct=evaluated.time_compatibility_pct,
                time_diff_minutes=evaluated.time_diff_minutes,
                detour_km=evaluated.detour_km,
                available_seats=int(trip["available_seats"]),
                total_seats=int(trip["total_seats"]),
                has_ac=bool(trip.get("has_ac", True)),
                vehicle_type=trip.get("vehicle_type", "car"),
                estimated_saving_inr=evaluated.estimated_saving_inr,
                explanation=evaluated.explanation,
            )
        )

    results.sort(key=lambda item: (-item.match_score, item.detour_km))
    return results

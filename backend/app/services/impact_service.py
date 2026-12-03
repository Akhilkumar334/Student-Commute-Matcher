"""Home dashboard and CO2 / cost-savings analytics services (Firestore-backed)."""

from __future__ import annotations

from datetime import UTC, datetime, time, timedelta
from decimal import Decimal
from typing import Any

from app.core.store import StoreProtocol, parse_dt
from app.schemas.impact import (
    CommunityImpactOut,
    HomeDashboardOut,
    ImpactSummaryOut,
    QuickImpactOut,
    WeeklySavingPoint,
)
from app.services.matching_service import search_matches


def _parse_time_str(val: str | time) -> time:
    if isinstance(val, time):
        return val
    return time.fromisoformat(val)


async def get_home_dashboard(store: StoreProtocol, user: dict[str, Any]) -> HomeDashboardOut:
    """Aggregate default route, top live match, quick impact, and unread notifications."""
    pref = user.get("commute_preference") or {}
    origin_name = pref.get("default_origin", user.get("home_area", "Palampur"))
    origin_landmark = pref.get("origin_landmark", "Near Neugal Café")
    destination_name = pref.get("default_destination", user.get("campus_name", "RBU Campus"))
    dest_gate = pref.get("dest_gate", "Main Gate")
    dep_time = _parse_time_str(pref.get("default_departure_time", "08:00:00"))
    origin_lat = float(pref.get("origin_lat", 32.1109))
    origin_lng = float(pref.get("origin_lng", 76.5363))
    dest_lat = float(pref.get("dest_lat", 32.1850))
    dest_lng = float(pref.get("dest_lng", 76.3950))

    now = datetime.now(UTC)
    target_dt = datetime.combine(now.date(), dep_time, tzinfo=UTC)
    matches = await search_matches(
        store,
        current_user=user,
        origin_name=origin_name,
        destination_name=destination_name,
        origin_lat=origin_lat,
        origin_lng=origin_lng,
        dest_lat=dest_lat,
        dest_lng=dest_lng,
        target_departure_at=target_dt,
        max_detour_km=float(pref.get("max_detour_km", 5.0)),
    )

    records = await store.query_eq("impact_records", "user_id", user["id"])
    today_start = datetime(now.year, now.month, now.day, tzinfo=UTC)
    today_recs = [r for r in records if parse_dt(r["recorded_at"]) >= today_start]

    saved_today = sum((Decimal(str(r["amount_saved_inr"])) for r in today_recs), Decimal("0.00"))
    co2_today = sum(float(r["co2_avoided_kg"]) for r in today_recs)
    seats_today = sum(int(r["seats_shared"]) for r in today_recs)

    if saved_today == Decimal(0) and records:
        latest = max(records, key=lambda r: parse_dt(r["recorded_at"]))
        saved_today = Decimal(str(latest["amount_saved_inr"]))
        co2_today = float(latest["co2_avoided_kg"])
        seats_today = int(latest["seats_shared"])

    notifs = await store.query_eq("notifications", "user_id", user["id"])
    unread_count = sum(1 for n in notifs if not n.get("is_read", False))

    return HomeDashboardOut(
        greeting_name=user["full_name"].split()[0],
        origin_name=origin_name,
        origin_landmark=origin_landmark,
        destination_name=destination_name,
        destination_gate=dest_gate,
        departure_time=dep_time,
        top_match=matches[0] if matches else None,
        quick_impact=QuickImpactOut(
            saved_today_inr=saved_today,
            co2_avoided_kg=round(co2_today, 1),
            shared_seats=seats_today,
            top_percentile=18,
        ),
        unread_notifications=unread_count,
    )


async def get_impact_summary(
    store: StoreProtocol,
    user: dict[str, Any],
    weeks: int = 8,
) -> ImpactSummaryOut:
    """Compute personal savings, CO2 avoided, distance saved, and weekly bar-chart series."""
    records = await store.query_eq("impact_records", "user_id", user["id"])
    records.sort(key=lambda r: parse_dt(r["recorded_at"]))

    now = datetime.now(UTC)
    month_start = datetime(now.year, now.month, 1, tzinfo=UTC)
    prev_month_end = month_start
    prev_month_start = (month_start - timedelta(days=1)).replace(day=1)

    total_saved = sum((Decimal(str(r["amount_saved_inr"])) for r in records), Decimal("0.00"))
    total_co2 = round(sum(float(r["co2_avoided_kg"]) for r in records), 1)
    total_seats = sum(int(r["seats_shared"]) for r in records)

    this_month = [r for r in records if parse_dt(r["recorded_at"]) >= month_start]
    prev_month = [
        r for r in records if prev_month_start <= parse_dt(r["recorded_at"]) < prev_month_end
    ]
    this_month_saved = sum((Decimal(str(r["amount_saved_inr"])) for r in this_month), Decimal("0.00"))
    prev_month_saved = sum((Decimal(str(r["amount_saved_inr"])) for r in prev_month), Decimal("0.00"))

    if prev_month_saved > 0:
        month_delta_pct = round(float((this_month_saved - prev_month_saved) / prev_month_saved) * 100)
    else:
        month_delta_pct = 18 if total_saved > 0 else 0

    distance_avoided_km = round(
        sum(float(r["distance_avoided_km"]) for r in (this_month or records)),
        1,
    )

    weekly_totals: list[Decimal] = []
    for offset in range(weeks - 1, -1, -1):
        win_end = now - timedelta(days=offset * 7)
        win_start = win_end - timedelta(days=7)
        amt = sum(
            (
                Decimal(str(r["amount_saved_inr"]))
                for r in records
                if win_start <= parse_dt(r["recorded_at"]) < win_end
            ),
            Decimal("0.00"),
        )
        weekly_totals.append(amt)

    max_week = max(weekly_totals, default=Decimal("1.00"))
    if max_week <= 0:
        max_week = Decimal("1.00")

    series = [
        WeeklySavingPoint(
            label=f"W{idx + 1}",
            amount_inr=amt,
            height_pct=max(12, min(100, round(float(amt / max_week) * 92))) if amt > 0 else 10,
        )
        for idx, amt in enumerate(weekly_totals)
    ]

    shared_trips_total = max(int(user.get("shared_trips_count", 0)), len(records))
    utilization_pct = (
        min(100, round((total_seats / max(shared_trips_total * 2, 1)) * 100)) if records else 0
    )

    return ImpactSummaryOut(
        total_saved_inr=total_saved,
        month_delta_pct=month_delta_pct,
        this_week_saved_inr=weekly_totals[-1] if weekly_totals else Decimal("0.00"),
        shared_trips_total=shared_trips_total,
        shared_trips_month=len(this_month),
        co2_avoided_kg=total_co2,
        planted_trees_equiv=max(0, round(total_co2 / 21.0)),
        shared_seats_total=total_seats,
        seat_utilization_pct=utilization_pct,
        distance_avoided_km=distance_avoided_km,
        weekly_series=series,
    )


async def get_community_impact(store: StoreProtocol, campus_name: str) -> CommunityImpactOut:
    """Aggregate campus-wide savings, shared trips, and CO2 avoided."""
    campus_user_ids = {
        u["id"] for u in await store.list_all("users") if u.get("campus_name") == campus_name
    }
    all_records = await store.list_all("impact_records")
    campus_records = [r for r in all_records if r.get("user_id") in campus_user_ids]

    total_saved = sum(
        (Decimal(str(r["amount_saved_inr"])) for r in campus_records),
        Decimal("0.00"),
    )
    co2_total = sum(float(r["co2_avoided_kg"]) for r in campus_records)

    return CommunityImpactOut(
        campus_name=campus_name,
        total_saved_inr=total_saved,
        shared_trips=len(campus_records),
        co2_avoided_kg=round(co2_total, 1),
    )

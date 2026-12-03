"""Home dashboard and CO2 / cost-savings analytics services."""

from __future__ import annotations

from datetime import UTC, datetime, time, timedelta
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import ImpactRecord, Notification, User
from app.schemas.impact import (
    CommunityImpactOut,
    HomeDashboardOut,
    ImpactSummaryOut,
    QuickImpactOut,
    WeeklySavingPoint,
)
from app.services.matching_service import search_matches


async def get_home_dashboard(db: AsyncSession, user: User) -> HomeDashboardOut:
    """Aggregate default route, top live match, quick impact, and unread notifications."""
    pref = user.commute_preference
    origin_name = pref.default_origin if pref else user.home_area
    origin_landmark = pref.origin_landmark if pref else "Near Neugal Café"
    destination_name = pref.default_destination if pref else user.campus_name
    dest_gate = pref.dest_gate if pref else "Main Gate"
    dep_time = pref.default_departure_time if pref else time(8, 0)
    origin_lat = pref.origin_lat if pref else 32.1109
    origin_lng = pref.origin_lng if pref else 76.5363
    dest_lat = pref.dest_lat if pref else 32.1850
    dest_lng = pref.dest_lng if pref else 76.3950

    now = datetime.now(UTC)
    target_dt = datetime.combine(now.date(), dep_time, tzinfo=UTC)
    matches = await search_matches(
        db,
        current_user=user,
        origin_name=origin_name,
        destination_name=destination_name,
        origin_lat=origin_lat,
        origin_lng=origin_lng,
        dest_lat=dest_lat,
        dest_lng=dest_lng,
        target_departure_at=target_dt,
        max_detour_km=pref.max_detour_km if pref else 5.0,
    )

    today_start = datetime(now.year, now.month, now.day, tzinfo=UTC)
    today_stmt = select(
        func.coalesce(func.sum(ImpactRecord.amount_saved_inr), Decimal("0.00")),
        func.coalesce(func.sum(ImpactRecord.co2_avoided_kg), 0.0),
        func.coalesce(func.sum(ImpactRecord.seats_shared), 0),
    ).where(ImpactRecord.user_id == user.id, ImpactRecord.recorded_at >= today_start)
    saved_today, co2_today, seats_today = (await db.execute(today_stmt)).one()

    # Fallback to most recent impact entry if nothing recorded specifically today
    if Decimal(saved_today) == Decimal(0):
        latest_stmt = (
            select(ImpactRecord)
            .where(ImpactRecord.user_id == user.id)
            .order_by(ImpactRecord.recorded_at.desc())
            .limit(1)
        )
        latest = (await db.execute(latest_stmt)).scalar_one_or_none()
        if latest is not None:
            saved_today = latest.amount_saved_inr
            co2_today = latest.co2_avoided_kg
            seats_today = latest.seats_shared

    unread_stmt = select(func.count(Notification.id)).where(
        Notification.user_id == user.id,
        Notification.is_read.is_(False),
    )
    unread_count = (await db.execute(unread_stmt)).scalar_one()

    return HomeDashboardOut(
        greeting_name=user.full_name.split()[0],
        origin_name=origin_name,
        origin_landmark=origin_landmark,
        destination_name=destination_name,
        destination_gate=dest_gate,
        departure_time=dep_time,
        top_match=matches[0] if matches else None,
        quick_impact=QuickImpactOut(
            saved_today_inr=Decimal(saved_today),
            co2_avoided_kg=round(float(co2_today), 1),
            shared_seats=int(seats_today),
            top_percentile=18,
        ),
        unread_notifications=int(unread_count),
    )


def _ensure_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt.astimezone(UTC)


async def get_impact_summary(
    db: AsyncSession,
    user: User,
    weeks: int = 8,
) -> ImpactSummaryOut:
    """Compute personal savings, CO2 avoided, distance saved, and weekly bar-chart series."""
    records_stmt = (
        select(ImpactRecord)
        .where(ImpactRecord.user_id == user.id)
        .order_by(ImpactRecord.recorded_at.asc())
    )
    records = (await db.execute(records_stmt)).scalars().all()

    now = datetime.now(UTC)
    month_start = datetime(now.year, now.month, 1, tzinfo=UTC)
    prev_month_end = month_start
    prev_month_start = (month_start - timedelta(days=1)).replace(day=1)

    total_saved = sum((r.amount_saved_inr for r in records), Decimal("0.00"))
    total_co2 = round(sum(r.co2_avoided_kg for r in records), 1)
    total_seats = sum(r.seats_shared for r in records)

    this_month_records = [r for r in records if _ensure_utc(r.recorded_at) >= month_start]
    prev_month_records = [
        r for r in records if prev_month_start <= _ensure_utc(r.recorded_at) < prev_month_end
    ]
    this_month_saved = sum((r.amount_saved_inr for r in this_month_records), Decimal("0.00"))
    prev_month_saved = sum((r.amount_saved_inr for r in prev_month_records), Decimal("0.00"))

    if prev_month_saved > 0:
        month_delta_pct = round(float((this_month_saved - prev_month_saved) / prev_month_saved) * 100)
    else:
        month_delta_pct = 18 if total_saved > 0 else 0

    distance_avoided_km = round(
        sum(r.distance_avoided_km for r in (this_month_records or records)),
        1,
    )

    # Bucket into N rolling 7-day windows ending today
    weekly_totals: list[Decimal] = []
    for offset in range(weeks - 1, -1, -1):
        win_end = now - timedelta(days=offset * 7)
        win_start = win_end - timedelta(days=7)
        amt = sum(
            (r.amount_saved_inr for r in records if win_start <= _ensure_utc(r.recorded_at) < win_end),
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

    shared_trips_total = max(user.shared_trips_count, len(records))
    utilization_pct = min(100, round((total_seats / max(shared_trips_total * 2, 1)) * 100)) if records else 0

    return ImpactSummaryOut(
        total_saved_inr=total_saved,
        month_delta_pct=month_delta_pct,
        this_week_saved_inr=weekly_totals[-1] if weekly_totals else Decimal("0.00"),
        shared_trips_total=shared_trips_total,
        shared_trips_month=len(this_month_records),
        co2_avoided_kg=total_co2,
        planted_trees_equiv=max(0, round(total_co2 / 21.0)),
        shared_seats_total=total_seats,
        seat_utilization_pct=utilization_pct,
        distance_avoided_km=distance_avoided_km,
        weekly_series=series,
    )


async def get_community_impact(db: AsyncSession, campus_name: str) -> CommunityImpactOut:
    """Aggregate campus-wide savings, shared trips, and CO2 avoided."""
    stmt = (
        select(
            func.coalesce(func.sum(ImpactRecord.amount_saved_inr), Decimal("0.00")),
            func.count(ImpactRecord.id),
            func.coalesce(func.sum(ImpactRecord.co2_avoided_kg), 0.0),
        )
        .join(User, User.id == ImpactRecord.user_id)
        .where(User.campus_name == campus_name)
    )
    total_saved, shared_count, co2_total = (await db.execute(stmt)).one()

    return CommunityImpactOut(
        campus_name=campus_name,
        total_saved_inr=Decimal(total_saved),
        shared_trips=int(shared_count),
        co2_avoided_kg=round(float(co2_total), 1),
    )

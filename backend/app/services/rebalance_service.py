"""Disruption detection and automatic alternate-trip rebalancing engine."""

from __future__ import annotations

import uuid

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models import (
    Notification,
    RebalanceEvent,
    RequestStatus,
    RideRequest,
    Trip,
    TripStatus,
    User,
)
from app.schemas.rebalance import RebalanceCandidate, RebalanceEventOut
from app.services.matching_service import format_time_label, score_trip_match


async def _find_candidates_for_trip(
    db: AsyncSession,
    cancelled_trip: Trip,
    passenger_id: uuid.UUID,
    pickup_name: str,
    pickup_lat: float,
    pickup_lng: float,
) -> list[dict]:
    stmt = (
        select(Trip)
        .where(
            Trip.id != cancelled_trip.id,
            Trip.status == TripStatus.UPCOMING.value,
            Trip.available_seats >= 1,
            Trip.driver_id != passenger_id,
        )
        .order_by(Trip.departure_at.asc())
    )
    alternates = (await db.execute(stmt)).scalars().all()
    candidates: list[dict] = []

    for alt in alternates:
        evaluated = score_trip_match(
            alt,
            origin_name=pickup_name,
            destination_name=cancelled_trip.destination_name,
            origin_lat=pickup_lat,
            origin_lng=pickup_lng,
            dest_lat=cancelled_trip.dest_lat,
            dest_lng=cancelled_trip.dest_lng,
            target_departure_at=cancelled_trip.departure_at,
            max_detour_km=max(alt.max_detour_km, 5.0),
        )
        if evaluated is None:
            continue
        candidates.append(
            {
                "trip_id": str(alt.id),
                "driver_name": alt.driver.full_name,
                "driver_initials": alt.driver.initials,
                "avatar_tone": alt.driver.avatar_tone,
                "vehicle_type": alt.vehicle_type,
                "departure_at": alt.departure_at.isoformat(),
                "departure_label": format_time_label(alt.departure_at),
                "available_seats": alt.available_seats,
                "match_score": evaluated.match_score,
                "detour_km": evaluated.detour_km,
            }
        )

    candidates.sort(key=lambda c: (-c["match_score"], c["detour_km"]))
    return candidates[:5]


async def cancel_trip_and_rebalance(
    db: AsyncSession,
    driver: User,
    trip_id: uuid.UUID,
) -> list[RebalanceEvent]:
    """Cancel a driver's trip and create rebalance events + notifications for affected riders."""
    stmt = (
        select(Trip)
        .options(selectinload(Trip.ride_requests).selectinload(RideRequest.passenger))
        .where(Trip.id == trip_id)
        .with_for_update()
    )
    trip = (await db.execute(stmt)).scalar_one_or_none()
    if trip is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trip not found")
    if trip.driver_id != driver.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not the trip driver")
    if trip.status == TripStatus.CANCELLED.value:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Trip is already cancelled")

    trip.status = TripStatus.CANCELLED.value
    affected = [
        req
        for req in trip.ride_requests
        if req.status in (RequestStatus.CONFIRMED.value, RequestStatus.REQUESTED.value)
    ]

    events: list[RebalanceEvent] = []
    for req in affected:
        req.status = RequestStatus.CANCELLED.value
        candidates = await _find_candidates_for_trip(
            db,
            trip,
            req.passenger_id,
            req.pickup_name,
            req.pickup_lat,
            req.pickup_lng,
        )
        event = RebalanceEvent(
            cancelled_trip_id=trip.id,
            passenger_id=req.passenger_id,
            candidate_snapshots=candidates,
            total_affected_passengers=len(affected),
            reassigned_passengers=0,
            status="pending",
        )
        db.add(event)
        await db.flush()

        db.add(
            Notification(
                user_id=req.passenger_id,
                kind="rebalance",
                title="Your driver cancelled",
                body=f"CommuteX found {len(candidates)} alternate trip(s) along your route.",
                payload={"rebalance_event_id": str(event.id), "cancelled_trip_id": str(trip.id)},
            )
        )
        events.append(event)

    await db.commit()
    for event in events:
        await db.refresh(event)
    return events


async def list_rebalance_events(db: AsyncSession, passenger: User) -> list[RebalanceEventOut]:
    """Return active and recent rebalance events for a student."""
    stmt = (
        select(RebalanceEvent)
        .where(RebalanceEvent.passenger_id == passenger.id)
        .order_by(RebalanceEvent.created_at.desc())
    )
    events = (await db.execute(stmt)).scalars().all()
    return [
        RebalanceEventOut(
            id=e.id,
            cancelled_trip_id=e.cancelled_trip_id,
            passenger_id=e.passenger_id,
            selected_trip_id=e.selected_trip_id,
            candidates=[RebalanceCandidate(**c) for c in e.candidate_snapshots],
            total_affected_passengers=e.total_affected_passengers,
            reassigned_passengers=e.reassigned_passengers,
            status=e.status,
            created_at=e.created_at,
        )
        for e in events
    ]


async def accept_rebalance_event(
    db: AsyncSession,
    passenger: User,
    event_id: uuid.UUID,
    selected_trip_id: uuid.UUID,
) -> RebalanceEventOut:
    """Atomically transfer an affected passenger onto an alternate trip."""
    ev_stmt = select(RebalanceEvent).where(RebalanceEvent.id == event_id).with_for_update()
    event = (await db.execute(ev_stmt)).scalar_one_or_none()
    if event is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Rebalance event not found")
    if event.passenger_id != passenger.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not your rebalance event")
    if event.status == "reassigned":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Already reassigned")

    trip_stmt = select(Trip).where(Trip.id == selected_trip_id).with_for_update()
    new_trip = (await db.execute(trip_stmt)).scalar_one_or_none()
    if new_trip is None or new_trip.status != TripStatus.UPCOMING.value:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Alternate trip unavailable")
    if new_trip.available_seats < 1:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Selected alternate trip is now full")

    matched_snapshot = next(
        (c for c in event.candidate_snapshots if c["trip_id"] == str(selected_trip_id)),
        None,
    )
    match_score = matched_snapshot["match_score"] if matched_snapshot else 90
    detour_km = matched_snapshot["detour_km"] if matched_snapshot else 1.0

    new_trip.available_seats -= 1

    old_req_stmt = select(RideRequest).where(
        RideRequest.trip_id == event.cancelled_trip_id,
        RideRequest.passenger_id == passenger.id,
    )
    old_req = (await db.execute(old_req_stmt)).scalar_one_or_none()
    if old_req is not None:
        old_req.status = RequestStatus.REASSIGNED.value

    new_req = RideRequest(
        trip_id=new_trip.id,
        passenger_id=passenger.id,
        pickup_name=old_req.pickup_name if old_req else new_trip.origin_name,
        pickup_lat=old_req.pickup_lat if old_req else new_trip.origin_lat,
        pickup_lng=old_req.pickup_lng if old_req else new_trip.origin_lng,
        dropoff_name=old_req.dropoff_name if old_req else new_trip.destination_name,
        match_score=match_score,
        route_overlap_pct=min(99, match_score + 2),
        time_compatibility_pct=match_score,
        detour_km=detour_km,
        estimated_saving_inr=new_trip.estimated_saving_inr,
        status=RequestStatus.CONFIRMED.value,
        reassigned_from_trip_id=event.cancelled_trip_id,
    )
    db.add(new_req)

    event.selected_trip_id = new_trip.id
    event.reassigned_passengers = event.reassigned_passengers + 1
    event.status = "reassigned"

    notif_stmt = select(Notification).where(
        Notification.user_id == passenger.id,
        Notification.is_read.is_(False),
    )
    for notif in (await db.execute(notif_stmt)).scalars().all():
        if notif.payload.get("rebalance_event_id") == str(event.id):
            notif.is_read = True

    await db.commit()
    await db.refresh(event)

    return RebalanceEventOut(
        id=event.id,
        cancelled_trip_id=event.cancelled_trip_id,
        passenger_id=event.passenger_id,
        selected_trip_id=event.selected_trip_id,
        candidates=[RebalanceCandidate(**c) for c in event.candidate_snapshots],
        total_affected_passengers=event.total_affected_passengers,
        reassigned_passengers=event.reassigned_passengers,
        status=event.status,
        created_at=event.created_at,
    )


async def list_notifications(db: AsyncSession, user: User) -> list[Notification]:
    """Return notifications for the signed-in student."""
    stmt = (
        select(Notification)
        .where(Notification.user_id == user.id)
        .order_by(Notification.created_at.desc())
    )
    return list((await db.execute(stmt)).scalars().all())

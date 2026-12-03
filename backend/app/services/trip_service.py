"""Trip creation, atomic seat reservation, request lifecycle, and timeline queries."""

from __future__ import annotations

import uuid
from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models import ImpactRecord, RequestStatus, RideRequest, Trip, TripStatus, User
from app.schemas.trip import (
    DriverSummary,
    IncomingRequestsResponse,
    IncomingRideRequestItem,
    PassengerChip,
    RideRequestCreate,
    TripCreate,
    TripsListResponse,
    TripTimelineItem,
)
from app.services.matching_service import haversine_km, score_trip_match


def _build_driver_summary(driver: User) -> DriverSummary:
    return DriverSummary(
        id=driver.id,
        full_name=driver.full_name,
        initials=driver.initials,
        campus_name=driver.campus_name,
        is_verified=driver.is_verified,
        avatar_tone=driver.avatar_tone,
        shared_trips_count=driver.shared_trips_count,
    )


async def create_trip(db: AsyncSession, driver: User, payload: TripCreate) -> Trip:
    """Publish a new commute trip offered by a verified, active student driver."""
    if driver.is_banned:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your driver account has been permanently banned by an administrator.",
        )
    if driver.is_suspended:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your driver account is currently suspended pending admin review.",
        )
    if driver.profession == "student" and driver.student_verification_status != "verified":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Students must verify their Student ID card before offering rides.",
        )
    if driver.driver_verification_status != "verified":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only verified drivers can offer rides. Submit your driving licence and vehicle documents for verification.",
        )

    distance_km = round(
        max(3.5, haversine_km(payload.origin_lat, payload.origin_lng, payload.dest_lat, payload.dest_lng)),
        1,
    )
    saving_per_seat = Decimal(str(round(distance_km * 2.55, 2)))
    co2_kg = round(distance_km * 0.145, 2)
    seats = 1 if payload.vehicle_type == "bike" else payload.total_seats

    trip = Trip(
        driver_id=driver.id,
        origin_name=payload.origin_name,
        origin_landmark=payload.origin_landmark,
        origin_lat=payload.origin_lat,
        origin_lng=payload.origin_lng,
        destination_name=payload.destination_name,
        destination_gate=payload.destination_gate,
        dest_lat=payload.dest_lat,
        dest_lng=payload.dest_lng,
        route_waypoints=[
            {"name": payload.origin_name, "lat": payload.origin_lat, "lng": payload.origin_lng},
            {"name": payload.destination_name, "lat": payload.dest_lat, "lng": payload.dest_lng},
        ],
        departure_at=payload.departure_at,
        total_seats=seats,
        available_seats=seats,
        max_detour_km=payload.max_detour_km,
        pickup_flexibility_min=payload.pickup_flexibility_min,
        has_ac=payload.has_ac if payload.vehicle_type == "car" else False,
        vehicle_type=payload.vehicle_type,
        estimated_distance_km=distance_km,
        estimated_saving_inr=saving_per_seat,
        estimated_co2_kg=co2_kg,
        status=TripStatus.UPCOMING.value,
    )
    db.add(trip)
    await db.commit()
    await db.refresh(trip)
    return trip


async def request_ride(db: AsyncSession, passenger: User, payload: RideRequestCreate) -> RideRequest:
    """Create a ride request on an available upcoming trip using row-level locking."""
    stmt = select(Trip).where(Trip.id == payload.trip_id).with_for_update()
    trip = (await db.execute(stmt)).scalar_one_or_none()
    if trip is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trip not found")
    if trip.driver_id == passenger.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot request a seat on your own trip",
        )
    if trip.status != TripStatus.UPCOMING.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Trip is no longer accepting requests",
        )
    if trip.available_seats < 1:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="No available seats remaining on this trip",
        )

    existing_stmt = select(RideRequest).where(
        RideRequest.trip_id == trip.id,
        RideRequest.passenger_id == passenger.id,
        RideRequest.status.in_([RequestStatus.REQUESTED.value, RequestStatus.CONFIRMED.value]),
    )
    if (await db.execute(existing_stmt)).scalar_one_or_none() is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You already have an active request for this trip",
        )

    eval_result = score_trip_match(
        trip,
        origin_name=payload.pickup_name,
        destination_name=payload.dropoff_name,
        origin_lat=payload.pickup_lat,
        origin_lng=payload.pickup_lng,
        dest_lat=trip.dest_lat,
        dest_lng=trip.dest_lng,
        target_departure_at=trip.departure_at,
        max_detour_km=max(trip.max_detour_km, 5.0),
    )

    ride_req = RideRequest(
        trip_id=trip.id,
        passenger_id=passenger.id,
        pickup_name=payload.pickup_name,
        pickup_lat=payload.pickup_lat,
        pickup_lng=payload.pickup_lng,
        dropoff_name=payload.dropoff_name,
        match_score=eval_result.match_score if eval_result else 88,
        route_overlap_pct=eval_result.route_overlap_pct if eval_result else 90,
        time_compatibility_pct=eval_result.time_compatibility_pct if eval_result else 90,
        detour_km=eval_result.detour_km if eval_result else 1.0,
        estimated_saving_inr=trip.estimated_saving_inr,
        status=RequestStatus.REQUESTED.value,
    )
    db.add(ride_req)
    await db.commit()
    await db.refresh(ride_req)
    return ride_req


async def accept_ride_request(db: AsyncSession, driver: User, request_id: uuid.UUID) -> RideRequest:
    """Accept a passenger request and atomically decrement available seats."""
    req_stmt = select(RideRequest).where(RideRequest.id == request_id).with_for_update()
    ride_req = (await db.execute(req_stmt)).scalar_one_or_none()
    if ride_req is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ride request not found")

    trip_stmt = select(Trip).where(Trip.id == ride_req.trip_id).with_for_update()
    trip = (await db.execute(trip_stmt)).scalar_one()
    if trip.driver_id != driver.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not the trip driver")
    if ride_req.status != RequestStatus.REQUESTED.value:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Request is not pending")
    if trip.available_seats < 1:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Trip is already full")

    trip.available_seats -= 1
    ride_req.status = RequestStatus.CONFIRMED.value
    await db.commit()
    await db.refresh(ride_req)
    return ride_req


async def decline_ride_request(db: AsyncSession, driver: User, request_id: uuid.UUID) -> RideRequest:
    """Decline a pending passenger request."""
    req_stmt = select(RideRequest).where(RideRequest.id == request_id).with_for_update()
    ride_req = (await db.execute(req_stmt)).scalar_one_or_none()
    if ride_req is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ride request not found")

    trip = (await db.execute(select(Trip).where(Trip.id == ride_req.trip_id))).scalar_one()
    if trip.driver_id != driver.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not the trip driver")
    if ride_req.status != RequestStatus.REQUESTED.value:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Request is not pending")

    ride_req.status = RequestStatus.DECLINED.value
    await db.commit()
    await db.refresh(ride_req)
    return ride_req


async def complete_trip(db: AsyncSession, driver: User, trip_id: uuid.UUID) -> Trip:
    """Complete a trip and record cost savings and CO2 avoided for driver & passengers."""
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
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cancelled trip cannot complete")
    if trip.status == TripStatus.COMPLETED.value:
        return trip

    trip.status = TripStatus.COMPLETED.value
    confirmed = [r for r in trip.ride_requests if r.status == RequestStatus.CONFIRMED.value]

    for req in confirmed:
        req.status = RequestStatus.COMPLETED.value
        req.passenger.shared_trips_count += 1
        db.add(
            ImpactRecord(
                user_id=req.passenger_id,
                trip_id=trip.id,
                ride_request_id=req.id,
                amount_saved_inr=req.estimated_saving_inr,
                co2_avoided_kg=trip.estimated_co2_kg,
                distance_avoided_km=trip.estimated_distance_km,
                seats_shared=1,
            )
        )

    if confirmed:
        driver.shared_trips_count += 1
        db.add(
            ImpactRecord(
                user_id=driver.id,
                trip_id=trip.id,
                amount_saved_inr=trip.estimated_saving_inr * len(confirmed),
                co2_avoided_kg=round(trip.estimated_co2_kg * len(confirmed), 2),
                distance_avoided_km=trip.estimated_distance_km,
                seats_shared=len(confirmed),
            )
        )

    await db.commit()
    await db.refresh(trip)
    return trip


def _trip_to_timeline_item(
    trip: Trip,
    *,
    role: str,
    user_request: RideRequest | None = None,
) -> TripTimelineItem:
    passengers = [
        PassengerChip(
            id=req.passenger.id,
            full_name=req.passenger.full_name,
            initials=req.passenger.initials,
            status=req.status,
        )
        for req in trip.ride_requests
        if req.status in (
            RequestStatus.CONFIRMED.value,
            RequestStatus.REQUESTED.value,
            RequestStatus.COMPLETED.value,
        )
    ]
    return TripTimelineItem(
        id=trip.id,
        role=role,
        driver=_build_driver_summary(trip.driver),
        origin_name=trip.origin_name,
        origin_landmark=trip.origin_landmark,
        destination_name=trip.destination_name,
        destination_gate=trip.destination_gate,
        departure_at=trip.departure_at,
        total_seats=trip.total_seats,
        available_seats=trip.available_seats,
        vehicle_type=trip.vehicle_type,
        has_ac=trip.has_ac,
        status=trip.status,
        request_id=user_request.id if user_request else None,
        request_status=user_request.status if user_request else None,
        match_score=user_request.match_score if user_request else None,
        estimated_saving_inr=user_request.estimated_saving_inr if user_request else trip.estimated_saving_inr,
        estimated_co2_kg=trip.estimated_co2_kg,
        passengers=passengers,
    )


async def list_my_trips(db: AsyncSession, user: User) -> TripsListResponse:
    """Fetch upcoming, active, completed, and cancelled trips for a student."""
    driver_stmt = (
        select(Trip)
        .options(selectinload(Trip.ride_requests).selectinload(RideRequest.passenger))
        .where(Trip.driver_id == user.id)
        .order_by(Trip.departure_at.desc())
    )
    driver_trips = (await db.execute(driver_stmt)).scalars().all()

    req_stmt = (
        select(RideRequest)
        .options(
            selectinload(RideRequest.trip)
            .selectinload(Trip.ride_requests)
            .selectinload(RideRequest.passenger)
        )
        .where(RideRequest.passenger_id == user.id)
        .order_by(RideRequest.created_at.desc())
    )
    passenger_reqs = (await db.execute(req_stmt)).scalars().all()

    items: list[TripTimelineItem] = []
    seen_trip_ids: set[uuid.UUID] = set()

    for trip in driver_trips:
        seen_trip_ids.add(trip.id)
        items.append(_trip_to_timeline_item(trip, role="driver"))

    for req in passenger_reqs:
        if req.trip_id in seen_trip_ids:
            continue
        if req.status == RequestStatus.REASSIGNED.value:
            continue
        items.append(_trip_to_timeline_item(req.trip, role="passenger", user_request=req))

    upcoming = [i for i in items if i.status == TripStatus.UPCOMING.value]
    active = [i for i in items if i.status == TripStatus.ACTIVE.value]
    completed = [i for i in items if i.status == TripStatus.COMPLETED.value]
    cancelled = [i for i in items if i.status == TripStatus.CANCELLED.value]

    return TripsListResponse(
        upcoming=upcoming,
        active=active,
        completed=completed,
        cancelled=cancelled,
    )


async def list_incoming_requests(db: AsyncSession, driver: User) -> IncomingRequestsResponse:
    """Fetch offered trips driven by the user and their incoming passenger requests."""
    stmt = (
        select(Trip)
        .options(selectinload(Trip.ride_requests).selectinload(RideRequest.passenger))
        .where(
            Trip.driver_id == driver.id,
            Trip.status.in_([TripStatus.UPCOMING.value, TripStatus.ACTIVE.value]),
        )
        .order_by(Trip.departure_at.asc())
    )
    trips = (await db.execute(stmt)).scalars().all()

    offered_rides = [_trip_to_timeline_item(t, role="driver") for t in trips]
    requests: list[IncomingRideRequestItem] = []

    for trip in trips:
        for req in trip.ride_requests:
            if req.status not in (
                RequestStatus.REQUESTED.value,
                RequestStatus.CONFIRMED.value,
                RequestStatus.DECLINED.value,
            ):
                continue
            requests.append(
                IncomingRideRequestItem(
                    id=req.id,
                    trip_id=trip.id,
                    requester_name=req.passenger.full_name,
                    requester_initials=req.passenger.initials,
                    requester_tone=req.passenger.avatar_tone,
                    campus_name=req.passenger.campus_name,
                    shared_trips_count=req.passenger.shared_trips_count,
                    pickup_name=req.pickup_name,
                    detour_km=req.detour_km,
                    route_overlap_pct=req.route_overlap_pct,
                    match_score=req.match_score,
                    seats_requested=1,
                    status=req.status,
                    estimated_saving_inr=req.estimated_saving_inr,
                    created_at=req.created_at,
                )
            )

    requests.sort(key=lambda r: r.created_at, reverse=True)
    return IncomingRequestsResponse(offered_rides=offered_rides, requests=requests)

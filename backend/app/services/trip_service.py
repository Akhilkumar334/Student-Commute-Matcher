"""Trip creation, transactional seat reservation, incoming requests, and timeline queries."""

from __future__ import annotations

import uuid
from decimal import Decimal
from typing import Any

from fastapi import HTTPException, status

from app.core.store import StoreProtocol, parse_dt, utc_now_iso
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


def build_driver_summary(driver: dict[str, Any]) -> DriverSummary:
    """Build DriverSummary DTO from a user document."""
    return DriverSummary(
        id=driver["id"],
        full_name=driver["full_name"],
        initials=driver["initials"],
        campus_name=driver["campus_name"],
        is_verified=bool(driver.get("is_verified", True)),
        avatar_tone=driver.get("avatar_tone", "green"),
        shared_trips_count=int(driver.get("shared_trips_count", 0)),
    )


async def create_trip(
    store: StoreProtocol,
    driver: dict[str, Any],
    payload: TripCreate,
) -> dict[str, Any]:
    """Publish a new commute trip offered by a verified, active student driver."""
    if driver.get("is_banned"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your driver account has been permanently banned by an administrator.",
        )
    if driver.get("is_suspended"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your driver account is currently suspended pending admin review.",
        )
    if driver.get("profession", "student") == "student" and driver.get("student_verification_status", "unverified") != "verified":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Students must verify their Student ID card before offering rides.",
        )
    if driver.get("driver_verification_status", "unverified") != "verified":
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

    trip_id = str(uuid.uuid4())
    trip_doc: dict[str, Any] = {
        "id": trip_id,
        "driver_id": driver["id"],
        "origin_name": payload.origin_name,
        "origin_landmark": payload.origin_landmark,
        "origin_lat": payload.origin_lat,
        "origin_lng": payload.origin_lng,
        "destination_name": payload.destination_name,
        "destination_gate": payload.destination_gate,
        "dest_lat": payload.dest_lat,
        "dest_lng": payload.dest_lng,
        "route_waypoints": [
            {"name": payload.origin_name, "lat": payload.origin_lat, "lng": payload.origin_lng},
            {"name": payload.destination_name, "lat": payload.dest_lat, "lng": payload.dest_lng},
        ],
        "departure_at": parse_dt(payload.departure_at).isoformat(),
        "total_seats": seats,
        "available_seats": seats,
        "max_detour_km": payload.max_detour_km,
        "pickup_flexibility_min": payload.pickup_flexibility_min,
        "has_ac": payload.has_ac if payload.vehicle_type == "car" else False,
        "vehicle_type": payload.vehicle_type,
        "estimated_distance_km": distance_km,
        "estimated_saving_inr": str(saving_per_seat),
        "estimated_co2_kg": co2_kg,
        "status": "upcoming",
        "created_at": utc_now_iso(),
    }
    return await store.set_doc("trips", trip_id, trip_doc)


async def request_ride(
    store: StoreProtocol,
    passenger: dict[str, Any],
    payload: RideRequestCreate,
) -> dict[str, Any]:
    """Create a ride request on an available upcoming trip transactionally."""
    trip = await store.get_doc("trips", payload.trip_id)
    if trip is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trip not found")

    eval_result = score_trip_match(
        trip,
        origin_name=payload.pickup_name,
        destination_name=payload.dropoff_name,
        origin_lat=payload.pickup_lat,
        origin_lng=payload.pickup_lng,
        dest_lat=float(trip.get("dest_lat", 32.1850)),
        dest_lng=float(trip.get("dest_lng", 76.3950)),
        target_departure_at=parse_dt(trip["departure_at"]),
        max_detour_km=max(float(trip.get("max_detour_km", 2.0)), 5.0),
    )

    req_id = str(uuid.uuid4())
    req_doc = {
        "id": req_id,
        "trip_id": payload.trip_id,
        "passenger_id": passenger["id"],
        "pickup_name": payload.pickup_name,
        "pickup_lat": payload.pickup_lat,
        "pickup_lng": payload.pickup_lng,
        "dropoff_name": payload.dropoff_name,
        "match_score": eval_result.match_score if eval_result else 88,
        "route_overlap_pct": eval_result.route_overlap_pct if eval_result else 90,
        "time_compatibility_pct": eval_result.time_compatibility_pct if eval_result else 90,
        "detour_km": eval_result.detour_km if eval_result else 1.0,
        "estimated_saving_inr": str(trip.get("estimated_saving_inr", "42.00")),
        "status": "requested",
        "reassigned_from_trip_id": None,
        "created_at": utc_now_iso(),
    }
    return await store.create_ride_request_tx(
        trip_id=payload.trip_id,
        passenger_id=passenger["id"],
        request_doc=req_doc,
    )


async def accept_ride_request(
    store: StoreProtocol,
    driver: dict[str, Any],
    request_id: str,
) -> dict[str, Any]:
    """Accept a passenger request and atomically decrement available seats."""
    return await store.accept_ride_request_tx(request_id=request_id, driver_id=driver["id"])


async def decline_ride_request(
    store: StoreProtocol,
    driver: dict[str, Any],
    request_id: str,
) -> dict[str, Any]:
    """Decline a pending passenger request."""
    return await store.decline_ride_request_tx(request_id=request_id, driver_id=driver["id"])


async def complete_trip(
    store: StoreProtocol,
    driver: dict[str, Any],
    trip_id: str,
) -> dict[str, Any]:
    """Mark a trip completed and credit savings/CO2 impact to driver and confirmed passengers."""
    trip = await store.get_doc("trips", trip_id)
    if trip is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trip not found")
    if trip.get("driver_id") != driver["id"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not the trip driver")
    if trip.get("status") == "cancelled":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cancelled trip cannot complete")
    if trip.get("status") == "completed":
        return trip

    updated_trip = await store.update_doc("trips", trip_id, {"status": "completed"})
    reqs = await store.query_eq("ride_requests", "trip_id", trip_id)
    confirmed = [r for r in reqs if r.get("status") == "confirmed"]
    now_iso = utc_now_iso()

    for req in confirmed:
        await store.update_doc("ride_requests", req["id"], {"status": "completed"})
        passenger = await store.get_doc("users", req["passenger_id"])
        if passenger:
            await store.update_doc(
                "users",
                passenger["id"],
                {"shared_trips_count": int(passenger.get("shared_trips_count", 0)) + 1},
            )
        rec_id = str(uuid.uuid4())
        await store.set_doc(
            "impact_records",
            rec_id,
            {
                "id": rec_id,
                "user_id": req["passenger_id"],
                "trip_id": trip_id,
                "ride_request_id": req["id"],
                "amount_saved_inr": str(req.get("estimated_saving_inr", "42.00")),
                "co2_avoided_kg": float(trip.get("estimated_co2_kg", 2.4)),
                "distance_avoided_km": float(trip.get("estimated_distance_km", 16.5)),
                "seats_shared": 1,
                "recorded_at": now_iso,
            },
        )

    if confirmed:
        await store.update_doc(
            "users",
            driver["id"],
            {"shared_trips_count": int(driver.get("shared_trips_count", 0)) + 1},
        )
        driver_saving = Decimal(str(trip.get("estimated_saving_inr", "42.00"))) * len(confirmed)
        rec_id = str(uuid.uuid4())
        await store.set_doc(
            "impact_records",
            rec_id,
            {
                "id": rec_id,
                "user_id": driver["id"],
                "trip_id": trip_id,
                "ride_request_id": None,
                "amount_saved_inr": str(driver_saving),
                "co2_avoided_kg": round(float(trip.get("estimated_co2_kg", 2.4)) * len(confirmed), 2),
                "distance_avoided_km": float(trip.get("estimated_distance_km", 16.5)),
                "seats_shared": len(confirmed),
                "recorded_at": now_iso,
            },
        )

    return updated_trip


def _trip_to_timeline_item(
    trip: dict[str, Any],
    *,
    driver: dict[str, Any],
    trip_requests: list[dict[str, Any]],
    users_by_id: dict[str, dict[str, Any]],
    role: str,
    user_request: dict[str, Any] | None = None,
) -> TripTimelineItem:
    passengers: list[PassengerChip] = []
    for req in trip_requests:
        if req.get("status") not in ("confirmed", "requested", "completed"):
            continue
        p = users_by_id.get(req["passenger_id"])
        if p:
            passengers.append(
                PassengerChip(
                    id=p["id"],
                    full_name=p["full_name"],
                    initials=p["initials"],
                    status=req["status"],
                )
            )

    return TripTimelineItem(
        id=trip["id"],
        role=role,
        driver=build_driver_summary(driver),
        origin_name=trip["origin_name"],
        origin_landmark=trip.get("origin_landmark", ""),
        destination_name=trip["destination_name"],
        destination_gate=trip.get("destination_gate", "Main Gate"),
        departure_at=parse_dt(trip["departure_at"]),
        total_seats=int(trip["total_seats"]),
        available_seats=int(trip["available_seats"]),
        vehicle_type=trip.get("vehicle_type", "car"),
        has_ac=bool(trip.get("has_ac", True)),
        status=trip["status"],
        request_id=user_request["id"] if user_request else None,
        request_status=user_request["status"] if user_request else None,
        match_score=user_request.get("match_score") if user_request else None,
        estimated_saving_inr=Decimal(
            str(
                user_request.get("estimated_saving_inr")
                if user_request
                else trip.get("estimated_saving_inr", "42.00")
            )
        ),
        estimated_co2_kg=float(trip.get("estimated_co2_kg", 2.4)),
        passengers=passengers,
    )


async def list_my_trips(store: StoreProtocol, user: dict[str, Any]) -> TripsListResponse:
    """Fetch upcoming, active, completed, and cancelled trips for a student."""
    all_trips = {t["id"]: t for t in await store.list_all("trips")}
    all_users = {u["id"]: u for u in await store.list_all("users")}
    all_reqs = await store.list_all("ride_requests")

    reqs_by_trip: dict[str, list[dict[str, Any]]] = {}
    for req in all_reqs:
        reqs_by_trip.setdefault(req["trip_id"], []).append(req)

    driver_trips = sorted(
        [t for t in all_trips.values() if t.get("driver_id") == user["id"]],
        key=lambda t: parse_dt(t["departure_at"]),
        reverse=True,
    )
    passenger_reqs = sorted(
        [r for r in all_reqs if r.get("passenger_id") == user["id"]],
        key=lambda r: parse_dt(r["created_at"]),
        reverse=True,
    )

    items: list[TripTimelineItem] = []
    seen_trip_ids: set[str] = set()

    for trip in driver_trips:
        seen_trip_ids.add(trip["id"])
        driver = all_users.get(trip["driver_id"], user)
        items.append(
            _trip_to_timeline_item(
                trip,
                driver=driver,
                trip_requests=reqs_by_trip.get(trip["id"], []),
                users_by_id=all_users,
                role="driver",
            )
        )

    for req in passenger_reqs:
        trip_id = req["trip_id"]
        if trip_id in seen_trip_ids or req.get("status") == "reassigned":
            continue
        trip = all_trips.get(trip_id)
        if trip is None:
            continue
        driver = all_users.get(trip["driver_id"])
        if driver is None:
            continue
        items.append(
            _trip_to_timeline_item(
                trip,
                driver=driver,
                trip_requests=reqs_by_trip.get(trip_id, []),
                users_by_id=all_users,
                role="passenger",
                user_request=req,
            )
        )

    return TripsListResponse(
        upcoming=[i for i in items if i.status == "upcoming"],
        active=[i for i in items if i.status == "active"],
        completed=[i for i in items if i.status == "completed"],
        cancelled=[i for i in items if i.status == "cancelled"],
    )


async def list_incoming_requests(
    store: StoreProtocol,
    driver: dict[str, Any],
) -> IncomingRequestsResponse:
    """Fetch offered trips driven by the user and their incoming passenger requests."""
    all_users = {u["id"]: u for u in await store.list_all("users")}
    driver_trips = [
        t
        for t in await store.query_eq("trips", "driver_id", driver["id"])
        if t.get("status") in ("upcoming", "active")
    ]
    driver_trips.sort(key=lambda t: parse_dt(t["departure_at"]))

    offered_rides: list[TripTimelineItem] = []
    requests: list[IncomingRideRequestItem] = []

    for trip in driver_trips:
        trip_reqs = await store.query_eq("ride_requests", "trip_id", trip["id"])
        offered_rides.append(
            _trip_to_timeline_item(
                trip,
                driver=driver,
                trip_requests=trip_reqs,
                users_by_id=all_users,
                role="driver",
            )
        )
        for req in trip_reqs:
            if req.get("status") not in ("requested", "confirmed", "declined"):
                continue
            passenger = all_users.get(req["passenger_id"])
            if passenger is None:
                continue
            requests.append(
                IncomingRideRequestItem(
                    id=req["id"],
                    trip_id=trip["id"],
                    requester_name=passenger["full_name"],
                    requester_initials=passenger["initials"],
                    requester_tone=passenger.get("avatar_tone", "green"),
                    campus_name=passenger["campus_name"],
                    shared_trips_count=int(passenger.get("shared_trips_count", 0)),
                    pickup_name=req["pickup_name"],
                    detour_km=float(req.get("detour_km", 1.0)),
                    route_overlap_pct=int(req.get("route_overlap_pct", 90)),
                    match_score=int(req.get("match_score", 90)),
                    seats_requested=1,
                    status=req["status"],
                    estimated_saving_inr=Decimal(str(req.get("estimated_saving_inr", "42.00"))),
                    created_at=parse_dt(req["created_at"]),
                )
            )

    requests.sort(key=lambda r: r.created_at, reverse=True)
    return IncomingRequestsResponse(offered_rides=offered_rides, requests=requests)

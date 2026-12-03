"""Disruption detection and automatic alternate-trip rebalancing engine."""

from __future__ import annotations

import uuid
from typing import Any

from fastapi import HTTPException, status

from app.core.store import StoreProtocol, parse_dt, utc_now_iso
from app.schemas.rebalance import RebalanceCandidate, RebalanceEventOut
from app.services.matching_service import format_time_label, score_trip_match


async def _find_candidates_for_trip(
    store: StoreProtocol,
    cancelled_trip: dict[str, Any],
    passenger_id: str,
    pickup_name: str,
    pickup_lat: float,
    pickup_lng: float,
) -> list[dict[str, Any]]:
    upcoming = await store.query_eq("trips", "status", "upcoming")
    users_by_id = {u["id"]: u for u in await store.list_all("users")}
    candidates: list[dict[str, Any]] = []

    for alt in upcoming:
        if alt["id"] == cancelled_trip["id"]:
            continue
        if int(alt.get("available_seats", 0)) < 1:
            continue
        if alt.get("driver_id") == passenger_id:
            continue

        evaluated = score_trip_match(
            alt,
            origin_name=pickup_name,
            destination_name=cancelled_trip["destination_name"],
            origin_lat=pickup_lat,
            origin_lng=pickup_lng,
            dest_lat=float(cancelled_trip.get("dest_lat", 32.1850)),
            dest_lng=float(cancelled_trip.get("dest_lng", 76.3950)),
            target_departure_at=parse_dt(cancelled_trip["departure_at"]),
            max_detour_km=max(float(alt.get("max_detour_km", 2.0)), 5.0),
        )
        if evaluated is None:
            continue
        driver = users_by_id.get(alt["driver_id"])
        if driver is None:
            continue
        dep_dt = parse_dt(alt["departure_at"])
        candidates.append(
            {
                "trip_id": alt["id"],
                "driver_name": driver["full_name"],
                "driver_initials": driver["initials"],
                "avatar_tone": driver.get("avatar_tone", "green"),
                "vehicle_type": alt.get("vehicle_type", "car"),
                "departure_at": dep_dt.isoformat(),
                "departure_label": format_time_label(dep_dt),
                "available_seats": int(alt["available_seats"]),
                "match_score": evaluated.match_score,
                "detour_km": evaluated.detour_km,
            }
        )

    candidates.sort(key=lambda c: (-c["match_score"], c["detour_km"]))
    return candidates[:5]


def _event_to_out(e: dict[str, Any]) -> RebalanceEventOut:
    return RebalanceEventOut(
        id=e["id"],
        cancelled_trip_id=e["cancelled_trip_id"],
        passenger_id=e["passenger_id"],
        selected_trip_id=e.get("selected_trip_id"),
        candidates=[RebalanceCandidate(**c) for c in e.get("candidate_snapshots", [])],
        total_affected_passengers=int(e.get("total_affected_passengers", 1)),
        reassigned_passengers=int(e.get("reassigned_passengers", 0)),
        status=e["status"],
        created_at=parse_dt(e["created_at"]),
    )


async def cancel_trip_and_rebalance(
    store: StoreProtocol,
    driver: dict[str, Any],
    trip_id: str,
) -> list[RebalanceEventOut]:
    """Cancel a driver's trip and create rebalance events + notifications for affected riders."""
    trip = await store.get_doc("trips", trip_id)
    if trip is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trip not found")
    if trip.get("driver_id") != driver["id"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not the trip driver")
    if trip.get("status") == "cancelled":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Trip is already cancelled")

    await store.update_doc("trips", trip_id, {"status": "cancelled"})
    reqs = await store.query_eq("ride_requests", "trip_id", trip_id)
    affected = [r for r in reqs if r.get("status") in ("confirmed", "requested")]

    events: list[RebalanceEventOut] = []
    for req in affected:
        await store.update_doc("ride_requests", req["id"], {"status": "cancelled"})
        candidates = await _find_candidates_for_trip(
            store,
            trip,
            req["passenger_id"],
            req["pickup_name"],
            float(req.get("pickup_lat", 32.1109)),
            float(req.get("pickup_lng", 76.5363)),
        )
        event_id = str(uuid.uuid4())
        event_doc = {
            "id": event_id,
            "cancelled_trip_id": trip_id,
            "passenger_id": req["passenger_id"],
            "selected_trip_id": None,
            "candidate_snapshots": candidates,
            "total_affected_passengers": len(affected),
            "reassigned_passengers": 0,
            "status": "pending",
            "created_at": utc_now_iso(),
        }
        saved_event = await store.set_doc("rebalance_events", event_id, event_doc)

        notif_id = str(uuid.uuid4())
        await store.set_doc(
            "notifications",
            notif_id,
            {
                "id": notif_id,
                "user_id": req["passenger_id"],
                "kind": "rebalance",
                "title": "Your driver cancelled",
                "body": f"CommuteX found {len(candidates)} alternate trip(s) along your route.",
                "payload": {"rebalance_event_id": event_id, "cancelled_trip_id": trip_id},
                "is_read": False,
                "created_at": utc_now_iso(),
            },
        )
        events.append(_event_to_out(saved_event))

    return events


async def list_rebalance_events(
    store: StoreProtocol,
    passenger: dict[str, Any],
) -> list[RebalanceEventOut]:
    """Return active and recent rebalance events for a student."""
    raw = await store.query_eq("rebalance_events", "passenger_id", passenger["id"])
    raw.sort(key=lambda e: parse_dt(e["created_at"]), reverse=True)
    return [_event_to_out(e) for e in raw]


async def accept_rebalance_event(
    store: StoreProtocol,
    passenger: dict[str, Any],
    event_id: str,
    selected_trip_id: str,
) -> RebalanceEventOut:
    """Atomically transfer an affected passenger onto an alternate trip."""
    updated = await store.accept_rebalance_tx(
        event_id=event_id,
        passenger_id=passenger["id"],
        selected_trip_id=selected_trip_id,
    )
    return _event_to_out(updated)


async def list_notifications(store: StoreProtocol, user: dict[str, Any]) -> list[dict[str, Any]]:
    """Return notifications for the signed-in student."""
    items = await store.query_eq("notifications", "user_id", user["id"])
    items.sort(key=lambda n: parse_dt(n["created_at"]), reverse=True)
    return items

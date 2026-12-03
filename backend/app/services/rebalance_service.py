"""Disruption detection and automatic alternate-trip rebalancing engine."""

from __future__ import annotations

import uuid
from typing import Any

from fastapi import HTTPException, status

from app.core.constants import DEFAULT_DEST_LAT, DEFAULT_DEST_LNG, DEFAULT_ORIGIN_LAT, DEFAULT_ORIGIN_LNG
from app.core.store import StoreProtocol, parse_dt, ttl_expires_at, utc_now_iso
from app.schemas.rebalance import RebalanceCandidate, RebalanceEventOut
from app.services.matching_service import format_time_label, score_trip_match
from app.services.wallet_service import apply_driver_cancellation_fee


def _score_candidates_from_pool(
    upcoming: list[dict[str, Any]],
    drivers_by_id: dict[str, dict[str, Any]],
    cancelled_trip: dict[str, Any],
    passenger_id: str,
    pickup_name: str,
    pickup_lat: float,
    pickup_lng: float,
) -> list[dict[str, Any]]:
    candidates: list[dict[str, Any]] = []

    for alt in upcoming:
        if alt["id"] == cancelled_trip["id"]:
            continue
        if alt.get("is_paused"):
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
            dest_lat=float(cancelled_trip.get("dest_lat", DEFAULT_DEST_LAT)),
            dest_lng=float(cancelled_trip.get("dest_lng", DEFAULT_DEST_LNG)),
            target_departure_at=parse_dt(cancelled_trip["departure_at"]),
            max_detour_km=max(float(alt.get("max_detour_km", 2.0)), 5.0),
        )
        if evaluated is None:
            continue
        driver = alt.get("driver_summary") or drivers_by_id.get(alt["driver_id"])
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

    reqs = await store.query_eq("ride_requests", "trip_id", trip_id)
    affected = [r for r in reqs if r.get("status") in ("confirmed", "requested")]

    upcoming_pool = (
        await store.query_where("trips", filters=[("status", "==", "upcoming")], limit=50)
        if affected
        else []
    )
    missing_driver_ids = [
        alt["driver_id"]
        for alt in upcoming_pool
        if not alt.get("driver_summary") and alt["id"] != trip_id
    ]
    drivers_by_id = await store.get_docs_batch("users", missing_driver_ids)

    expires_at = ttl_expires_at()
    operations: list[dict[str, Any]] = [
        {"op": "update", "collection": "trips", "doc_id": trip_id, "fields": {"status": "cancelled"}}
    ]
    events: list[RebalanceEventOut] = []
    now_iso = utc_now_iso()

    for req in affected:
        operations.append(
            {
                "op": "update",
                "collection": "ride_requests",
                "doc_id": req["id"],
                "fields": {"status": "cancelled", "expires_at": expires_at},
            }
        )
        candidates = _score_candidates_from_pool(
            upcoming_pool,
            drivers_by_id,
            trip,
            req["passenger_id"],
            req["pickup_name"],
            float(req.get("pickup_lat", DEFAULT_ORIGIN_LAT)),
            float(req.get("pickup_lng", DEFAULT_ORIGIN_LNG)),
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
            "expires_at": expires_at,
            "created_at": now_iso,
        }
        operations.append(
            {
                "op": "set",
                "collection": "rebalance_events",
                "doc_id": event_id,
                "data": event_doc,
            }
        )

        notif_id = str(uuid.uuid4())
        operations.append(
            {
                "op": "set",
                "collection": "notifications",
                "doc_id": notif_id,
                "data": {
                    "id": notif_id,
                    "user_id": req["passenger_id"],
                    "kind": "rebalance",
                    "title": "Your driver cancelled",
                    "body": f"CommuteX found {len(candidates)} alternate trip(s) along your route.",
                    "payload": {"rebalance_event_id": event_id, "cancelled_trip_id": trip_id},
                    "is_read": False,
                    "expires_at": expires_at,
                    "created_at": now_iso,
                },
            }
        )
        events.append(_event_to_out(event_doc))

    await store.commit_batch(operations)
    await apply_driver_cancellation_fee(
        store,
        driver_id=driver["id"],
        trip=trip,
        affected_requests=affected,
    )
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
    items = await store.query_where(
        "notifications",
        filters=[("user_id", "==", user["id"])],
        order_by="created_at",
        descending=True,
        limit=25,
    )
    return items


async def mark_notifications_read(store: StoreProtocol, user: dict[str, Any]) -> int:
    """Mark all unread notifications for the signed-in student as read."""
    items = await store.query_eq("notifications", "user_id", user["id"])
    ops = [
        {"op": "update", "collection": "notifications", "doc_id": n["id"], "fields": {"is_read": True}}
        for n in items
        if not n.get("is_read", False)
    ]
    await store.commit_batch(ops)
    return len(ops)

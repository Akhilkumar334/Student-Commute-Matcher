"""Cloud Firestore persistence store and in-memory test double."""

from __future__ import annotations

import asyncio
import copy
from datetime import UTC, datetime
from typing import Any, Protocol

from fastapi import HTTPException, status
from firebase_admin import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

from app.core.firebase import get_firestore_client


def utc_now_iso() -> str:
    """Return ISO-8601 UTC timestamp string."""
    return datetime.now(UTC).isoformat()


def parse_dt(value: datetime | str) -> datetime:
    """Normalize Firestore Timestamp/datetime or ISO string to UTC-aware datetime."""
    if isinstance(value, datetime):
        return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)
    dt = datetime.fromisoformat(value)
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt.astimezone(UTC)


class StoreProtocol(Protocol):
    """Async repository interface backed by Cloud Firestore or MemoryStore."""

    async def ping(self) -> None: ...
    async def get_doc(self, collection: str, doc_id: str) -> dict[str, Any] | None: ...
    async def set_doc(self, collection: str, doc_id: str, data: dict[str, Any]) -> dict[str, Any]: ...
    async def update_doc(self, collection: str, doc_id: str, fields: dict[str, Any]) -> dict[str, Any]: ...
    async def query_eq(self, collection: str, field: str, value: Any) -> list[dict[str, Any]]: ...
    async def list_all(self, collection: str) -> list[dict[str, Any]]: ...
    async def create_ride_request_tx(
        self,
        *,
        trip_id: str,
        passenger_id: str,
        request_doc: dict[str, Any],
    ) -> dict[str, Any]: ...
    async def accept_ride_request_tx(
        self,
        *,
        request_id: str,
        driver_id: str,
    ) -> dict[str, Any]: ...
    async def decline_ride_request_tx(
        self,
        *,
        request_id: str,
        driver_id: str,
    ) -> dict[str, Any]: ...
    async def accept_rebalance_tx(
        self,
        *,
        event_id: str,
        passenger_id: str,
        selected_trip_id: str,
    ) -> dict[str, Any]: ...


class FirestoreStore:
    """Async wrapper over Google Cloud Firestore Admin SDK."""

    def __init__(self) -> None:
        self._client = get_firestore_client()

    async def ping(self) -> None:
        await asyncio.to_thread(lambda: list(self._client.collection("users").limit(1).stream()))

    async def get_doc(self, collection: str, doc_id: str) -> dict[str, Any] | None:
        def _run() -> dict[str, Any] | None:
            snap = self._client.collection(collection).document(doc_id).get()
            if not snap.exists:
                return None
            data = snap.to_dict() or {}
            data.setdefault("id", snap.id)
            return data

        return await asyncio.to_thread(_run)

    async def set_doc(self, collection: str, doc_id: str, data: dict[str, Any]) -> dict[str, Any]:
        payload = {**data, "id": doc_id}
        await asyncio.to_thread(
            lambda: self._client.collection(collection).document(doc_id).set(payload)
        )
        return payload

    async def update_doc(self, collection: str, doc_id: str, fields: dict[str, Any]) -> dict[str, Any]:
        def _run() -> dict[str, Any]:
            ref = self._client.collection(collection).document(doc_id)
            ref.update(fields)
            snap = ref.get()
            data = snap.to_dict() or {}
            data.setdefault("id", snap.id)
            return data

        return await asyncio.to_thread(_run)

    async def query_eq(self, collection: str, field: str, value: Any) -> list[dict[str, Any]]:
        def _run() -> list[dict[str, Any]]:
            snaps = (
                self._client.collection(collection)
                .where(filter=FieldFilter(field, "==", value))
                .stream()
            )
            items = []
            for snap in snaps:
                data = snap.to_dict() or {}
                data.setdefault("id", snap.id)
                items.append(data)
            return items

        return await asyncio.to_thread(_run)

    async def list_all(self, collection: str) -> list[dict[str, Any]]:
        def _run() -> list[dict[str, Any]]:
            snaps = self._client.collection(collection).stream()
            items = []
            for snap in snaps:
                data = snap.to_dict() or {}
                data.setdefault("id", snap.id)
                items.append(data)
            return items

        return await asyncio.to_thread(_run)

    async def create_ride_request_tx(
        self,
        *,
        trip_id: str,
        passenger_id: str,
        request_doc: dict[str, Any],
    ) -> dict[str, Any]:
        def _run() -> dict[str, Any]:
            existing = list(
                self._client.collection("ride_requests")
                .where(filter=FieldFilter("trip_id", "==", trip_id))
                .stream()
            )
            for snap in existing:
                row = snap.to_dict() or {}
                if row.get("passenger_id") == passenger_id and row.get("status") in (
                    "requested",
                    "confirmed",
                ):
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail="You already have an active request for this trip",
                    )

            tx = self._client.transaction()
            trip_ref = self._client.collection("trips").document(trip_id)
            req_ref = self._client.collection("ride_requests").document(request_doc["id"])

            @firestore.transactional
            def _in_tx(transaction):
                trip_snap = trip_ref.get(transaction=transaction)
                if not trip_snap.exists:
                    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trip not found")
                trip = trip_snap.to_dict() or {}
                if trip.get("driver_id") == passenger_id:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Cannot request a seat on your own trip",
                    )
                if trip.get("status") != "upcoming":
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Trip is no longer accepting requests",
                    )
                if int(trip.get("available_seats", 0)) < 1:
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail="No available seats remaining on this trip",
                    )
                payload = {
                    **request_doc,
                    "estimated_saving_inr": str(trip.get("estimated_saving_inr", "42.00")),
                }
                transaction.set(req_ref, payload)
                return payload

            return _in_tx(tx)

        return await asyncio.to_thread(_run)

    async def accept_ride_request_tx(
        self,
        *,
        request_id: str,
        driver_id: str,
    ) -> dict[str, Any]:
        def _run() -> dict[str, Any]:
            tx = self._client.transaction()
            req_ref = self._client.collection("ride_requests").document(request_id)

            @firestore.transactional
            def _in_tx(transaction):
                req_snap = req_ref.get(transaction=transaction)
                if not req_snap.exists:
                    raise HTTPException(
                        status_code=status.HTTP_404_NOT_FOUND,
                        detail="Ride request not found",
                    )
                req = req_snap.to_dict() or {}
                trip_ref = self._client.collection("trips").document(req["trip_id"])
                trip_snap = trip_ref.get(transaction=transaction)
                if not trip_snap.exists:
                    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trip not found")
                trip = trip_snap.to_dict() or {}
                if trip.get("driver_id") != driver_id:
                    raise HTTPException(
                        status_code=status.HTTP_403_FORBIDDEN,
                        detail="Not the trip driver",
                    )
                if req.get("status") != "requested":
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Request is not pending",
                    )
                seats = int(trip.get("available_seats", 0))
                if seats < 1:
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail="Trip is already full",
                    )
                transaction.update(trip_ref, {"available_seats": seats - 1})
                transaction.update(req_ref, {"status": "confirmed"})
                req["status"] = "confirmed"
                req["id"] = req_snap.id
                return req

            return _in_tx(tx)

        return await asyncio.to_thread(_run)

    async def decline_ride_request_tx(
        self,
        *,
        request_id: str,
        driver_id: str,
    ) -> dict[str, Any]:
        def _run() -> dict[str, Any]:
            tx = self._client.transaction()
            req_ref = self._client.collection("ride_requests").document(request_id)

            @firestore.transactional
            def _in_tx(transaction):
                req_snap = req_ref.get(transaction=transaction)
                if not req_snap.exists:
                    raise HTTPException(
                        status_code=status.HTTP_404_NOT_FOUND,
                        detail="Ride request not found",
                    )
                req = req_snap.to_dict() or {}
                trip_ref = self._client.collection("trips").document(req["trip_id"])
                trip_snap = trip_ref.get(transaction=transaction)
                trip = trip_snap.to_dict() or {}
                if trip.get("driver_id") != driver_id:
                    raise HTTPException(
                        status_code=status.HTTP_403_FORBIDDEN,
                        detail="Not the trip driver",
                    )
                if req.get("status") != "requested":
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Request is not pending",
                    )
                transaction.update(req_ref, {"status": "declined"})
                req["status"] = "declined"
                req["id"] = req_snap.id
                return req

            return _in_tx(tx)

        return await asyncio.to_thread(_run)

    async def accept_rebalance_tx(
        self,
        *,
        event_id: str,
        passenger_id: str,
        selected_trip_id: str,
    ) -> dict[str, Any]:
        def _run() -> dict[str, Any]:
            ev_ref = self._client.collection("rebalance_events").document(event_id)
            new_trip_ref = self._client.collection("trips").document(selected_trip_id)

            tx = self._client.transaction()

            @firestore.transactional
            def _in_tx(transaction):
                ev_snap = ev_ref.get(transaction=transaction)
                if not ev_snap.exists:
                    raise HTTPException(
                        status_code=status.HTTP_404_NOT_FOUND,
                        detail="Rebalance event not found",
                    )
                event = ev_snap.to_dict() or {}
                if event.get("passenger_id") != passenger_id:
                    raise HTTPException(
                        status_code=status.HTTP_403_FORBIDDEN,
                        detail="Not your rebalance event",
                    )
                if event.get("status") == "reassigned":
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Already reassigned",
                    )

                trip_snap = new_trip_ref.get(transaction=transaction)
                if not trip_snap.exists:
                    raise HTTPException(
                        status_code=status.HTTP_404_NOT_FOUND,
                        detail="Alternate trip unavailable",
                    )
                new_trip = trip_snap.to_dict() or {}
                if new_trip.get("status") != "upcoming":
                    raise HTTPException(
                        status_code=status.HTTP_404_NOT_FOUND,
                        detail="Alternate trip unavailable",
                    )
                seats = int(new_trip.get("available_seats", 0))
                if seats < 1:
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail="Selected alternate trip is now full",
                    )

                transaction.update(new_trip_ref, {"available_seats": seats - 1})
                updated_count = int(event.get("reassigned_passengers", 0)) + 1
                transaction.update(
                    ev_ref,
                    {
                        "selected_trip_id": selected_trip_id,
                        "reassigned_passengers": updated_count,
                        "status": "reassigned",
                    },
                )
                event["selected_trip_id"] = selected_trip_id
                event["reassigned_passengers"] = updated_count
                event["status"] = "reassigned"
                event["id"] = ev_snap.id
                return event, new_trip

            return _in_tx(tx)

        event, new_trip = await asyncio.to_thread(_run)

        old_reqs = await self.query_eq("ride_requests", "trip_id", event["cancelled_trip_id"])
        old_req = next((r for r in old_reqs if r.get("passenger_id") == passenger_id), None)
        if old_req is not None:
            await self.update_doc("ride_requests", old_req["id"], {"status": "reassigned"})

        import uuid

        matched = next(
            (c for c in event.get("candidate_snapshots", []) if c["trip_id"] == selected_trip_id),
            None,
        )
        match_score = matched["match_score"] if matched else 90
        detour_km = matched["detour_km"] if matched else 1.0
        new_req_id = str(uuid.uuid4())
        await self.set_doc(
            "ride_requests",
            new_req_id,
            {
                "id": new_req_id,
                "trip_id": selected_trip_id,
                "passenger_id": passenger_id,
                "pickup_name": old_req["pickup_name"] if old_req else new_trip["origin_name"],
                "pickup_lat": old_req["pickup_lat"] if old_req else new_trip["origin_lat"],
                "pickup_lng": old_req["pickup_lng"] if old_req else new_trip["origin_lng"],
                "dropoff_name": old_req["dropoff_name"] if old_req else new_trip["destination_name"],
                "match_score": match_score,
                "route_overlap_pct": min(99, match_score + 2),
                "time_compatibility_pct": match_score,
                "detour_km": detour_km,
                "estimated_saving_inr": str(new_trip.get("estimated_saving_inr", "42.00")),
                "status": "confirmed",
                "reassigned_from_trip_id": event["cancelled_trip_id"],
                "created_at": utc_now_iso(),
            },
        )

        notifs = await self.query_eq("notifications", "user_id", passenger_id)
        for n in notifs:
            if not n.get("is_read") and n.get("payload", {}).get("rebalance_event_id") == event_id:
                await self.update_doc("notifications", n["id"], {"is_read": True})

        return event


class MemoryStore:
    """Thread/async-safe in-memory Firestore store used by pytest."""

    def __init__(self) -> None:
        self._data: dict[str, dict[str, dict[str, Any]]] = {}
        self._lock = asyncio.Lock()

    async def ping(self) -> None:
        return None

    async def get_doc(self, collection: str, doc_id: str) -> dict[str, Any] | None:
        doc = self._data.get(collection, {}).get(doc_id)
        return copy.deepcopy(doc) if doc is not None else None

    async def set_doc(self, collection: str, doc_id: str, data: dict[str, Any]) -> dict[str, Any]:
        payload = copy.deepcopy(data)
        payload["id"] = doc_id
        self._data.setdefault(collection, {})[doc_id] = payload
        return copy.deepcopy(payload)

    async def update_doc(self, collection: str, doc_id: str, fields: dict[str, Any]) -> dict[str, Any]:
        bucket = self._data.setdefault(collection, {})
        if doc_id not in bucket:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
        bucket[doc_id].update(copy.deepcopy(fields))
        return copy.deepcopy(bucket[doc_id])

    async def query_eq(self, collection: str, field: str, value: Any) -> list[dict[str, Any]]:
        bucket = self._data.get(collection, {})
        return [copy.deepcopy(d) for d in bucket.values() if d.get(field) == value]

    async def list_all(self, collection: str) -> list[dict[str, Any]]:
        return [copy.deepcopy(d) for d in self._data.get(collection, {}).values()]

    async def create_ride_request_tx(
        self,
        *,
        trip_id: str,
        passenger_id: str,
        request_doc: dict[str, Any],
    ) -> dict[str, Any]:
        async with self._lock:
            trip = self._data.get("trips", {}).get(trip_id)
            if trip is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trip not found")
            if trip.get("driver_id") == passenger_id:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Cannot request a seat on your own trip",
                )
            if trip.get("status") != "upcoming":
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Trip is no longer accepting requests",
                )
            if int(trip.get("available_seats", 0)) < 1:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="No available seats remaining on this trip",
                )
            for r in self._data.get("ride_requests", {}).values():
                if (
                    r.get("trip_id") == trip_id
                    and r.get("passenger_id") == passenger_id
                    and r.get("status") in ("requested", "confirmed")
                ):
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail="You already have an active request for this trip",
                    )
            payload = {
                **copy.deepcopy(request_doc),
                "estimated_saving_inr": str(trip.get("estimated_saving_inr", "42.00")),
            }
            self._data.setdefault("ride_requests", {})[payload["id"]] = payload
            return copy.deepcopy(payload)

    async def accept_ride_request_tx(
        self,
        *,
        request_id: str,
        driver_id: str,
    ) -> dict[str, Any]:
        async with self._lock:
            req = self._data.get("ride_requests", {}).get(request_id)
            if req is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ride request not found")
            trip = self._data.get("trips", {}).get(req["trip_id"])
            if trip is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trip not found")
            if trip.get("driver_id") != driver_id:
                raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not the trip driver")
            if req.get("status") != "requested":
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Request is not pending")
            if int(trip.get("available_seats", 0)) < 1:
                raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Trip is already full")
            trip["available_seats"] = int(trip["available_seats"]) - 1
            req["status"] = "confirmed"
            return copy.deepcopy(req)

    async def decline_ride_request_tx(
        self,
        *,
        request_id: str,
        driver_id: str,
    ) -> dict[str, Any]:
        async with self._lock:
            req = self._data.get("ride_requests", {}).get(request_id)
            if req is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ride request not found")
            trip = self._data.get("trips", {}).get(req["trip_id"])
            if trip is None or trip.get("driver_id") != driver_id:
                raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not the trip driver")
            if req.get("status") != "requested":
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Request is not pending")
            req["status"] = "declined"
            return copy.deepcopy(req)

    async def accept_rebalance_tx(
        self,
        *,
        event_id: str,
        passenger_id: str,
        selected_trip_id: str,
    ) -> dict[str, Any]:
        import uuid

        async with self._lock:
            event = self._data.get("rebalance_events", {}).get(event_id)
            if event is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Rebalance event not found")
            if event.get("passenger_id") != passenger_id:
                raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not your rebalance event")
            if event.get("status") == "reassigned":
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Already reassigned")

            new_trip = self._data.get("trips", {}).get(selected_trip_id)
            if new_trip is None or new_trip.get("status") != "upcoming":
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Alternate trip unavailable")
            if int(new_trip.get("available_seats", 0)) < 1:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Selected alternate trip is now full",
                )

            new_trip["available_seats"] = int(new_trip["available_seats"]) - 1
            old_req = next(
                (
                    r
                    for r in self._data.get("ride_requests", {}).values()
                    if r.get("trip_id") == event["cancelled_trip_id"]
                    and r.get("passenger_id") == passenger_id
                ),
                None,
            )
            if old_req is not None:
                old_req["status"] = "reassigned"

            matched = next(
                (c for c in event.get("candidate_snapshots", []) if c["trip_id"] == selected_trip_id),
                None,
            )
            match_score = matched["match_score"] if matched else 90
            detour_km = matched["detour_km"] if matched else 1.0
            new_req_id = str(uuid.uuid4())
            self._data.setdefault("ride_requests", {})[new_req_id] = {
                "id": new_req_id,
                "trip_id": selected_trip_id,
                "passenger_id": passenger_id,
                "pickup_name": old_req["pickup_name"] if old_req else new_trip["origin_name"],
                "pickup_lat": old_req["pickup_lat"] if old_req else new_trip["origin_lat"],
                "pickup_lng": old_req["pickup_lng"] if old_req else new_trip["origin_lng"],
                "dropoff_name": old_req["dropoff_name"] if old_req else new_trip["destination_name"],
                "match_score": match_score,
                "route_overlap_pct": min(99, match_score + 2),
                "time_compatibility_pct": match_score,
                "detour_km": detour_km,
                "estimated_saving_inr": str(new_trip.get("estimated_saving_inr", "42.00")),
                "status": "confirmed",
                "reassigned_from_trip_id": event["cancelled_trip_id"],
                "created_at": utc_now_iso(),
            }

            event["selected_trip_id"] = selected_trip_id
            event["reassigned_passengers"] = int(event.get("reassigned_passengers", 0)) + 1
            event["status"] = "reassigned"

            for n in self._data.get("notifications", {}).values():
                if (
                    n.get("user_id") == passenger_id
                    and not n.get("is_read")
                    and n.get("payload", {}).get("rebalance_event_id") == event_id
                ):
                    n["is_read"] = True

            return copy.deepcopy(event)


_store_instance: StoreProtocol | None = None


def get_store() -> StoreProtocol:
    """FastAPI dependency returning the singleton Cloud Firestore store."""
    global _store_instance
    if _store_instance is None:
        _store_instance = FirestoreStore()
    return _store_instance

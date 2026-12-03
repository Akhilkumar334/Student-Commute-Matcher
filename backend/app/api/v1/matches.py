"""Smart route matching endpoints."""

from datetime import UTC, datetime, time, timedelta
from typing import Any

from fastapi import APIRouter, Depends, Query

from app.core.store import StoreProtocol, get_store
from app.schemas.trip import MatchCardOut
from app.services.auth_service import get_current_user
from app.services.matching_service import search_matches

router = APIRouter(prefix="/matches", tags=["matches"])


@router.get("/search", response_model=list[MatchCardOut])
async def search_commute_matches(
    origin: str = Query(default="Palampur"),
    destination: str = Query(default="RBU Campus"),
    origin_lat: float = Query(default=32.1109),
    origin_lng: float = Query(default=76.5363),
    dest_lat: float = Query(default=32.1850),
    dest_lng: float = Query(default=76.3950),
    departure_at: datetime | None = Query(default=None),
    max_detour_km: float = Query(default=5.0, ge=0.0, le=15.0),
    ac_only: bool = Query(default=False),
    vehicle_type: str | None = Query(default=None),
    current_user: dict[str, Any] = Depends(get_current_user),
    store: StoreProtocol = Depends(get_store),
) -> list[MatchCardOut]:
    """Find and rank compatible shared trips along the student's corridor."""
    if departure_at is None:
        now = datetime.now(UTC)
        target_dt = datetime.combine(now.date(), time(8, 0), tzinfo=UTC)
        if target_dt < now:
            target_dt = target_dt + timedelta(days=1)
    else:
        target_dt = departure_at
    return await search_matches(
        store,
        current_user=current_user,
        origin_name=origin,
        destination_name=destination,
        origin_lat=origin_lat,
        origin_lng=origin_lng,
        dest_lat=dest_lat,
        dest_lng=dest_lng,
        target_departure_at=target_dt,
        max_detour_km=max_detour_km,
        ac_only=ac_only,
        vehicle_type=vehicle_type,
    )

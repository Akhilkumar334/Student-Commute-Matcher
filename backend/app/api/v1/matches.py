"""Smart route matching endpoints."""

from datetime import UTC, datetime, time

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models import User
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
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[MatchCardOut]:
    """Find and rank compatible shared trips along the student's corridor."""
    target_dt = departure_at or datetime.combine(datetime.now(UTC).date(), time(8, 0), tzinfo=UTC)
    return await search_matches(
        db,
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

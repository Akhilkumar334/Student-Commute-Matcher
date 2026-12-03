"""Trip offering, timeline, completion, and disruption-triggering cancellation endpoints."""

import uuid

from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models import User
from app.schemas.rebalance import RebalanceCandidate, RebalanceEventOut
from app.schemas.trip import TripCreate, TripsListResponse, TripTimelineItem
from app.services.auth_service import get_current_user
from app.services.rebalance_service import cancel_trip_and_rebalance
from app.services.trip_service import (
    _build_driver_summary,
    complete_trip,
    create_trip,
    list_my_trips,
)

router = APIRouter(prefix="/trips", tags=["trips"])


@router.post("", response_model=TripTimelineItem, status_code=status.HTTP_201_CREATED)
async def publish_trip(
    payload: TripCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> TripTimelineItem:
    """Publish a new offered commute trip from the 4-step OfferDrawer."""
    trip = await create_trip(db, current_user, payload)
    return TripTimelineItem(
        id=trip.id,
        role="driver",
        driver=_build_driver_summary(current_user),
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
        estimated_saving_inr=trip.estimated_saving_inr,
        estimated_co2_kg=trip.estimated_co2_kg,
        passengers=[],
    )


@router.get("/my", response_model=TripsListResponse)
async def get_my_trips(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> TripsListResponse:
    """Return upcoming, active, completed, and cancelled trips for the signed-in student."""
    return await list_my_trips(db, current_user)


@router.post("/{trip_id}/complete")
async def mark_trip_completed(
    trip_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    """Mark an offered trip as completed and credit savings/CO2 impact."""
    trip = await complete_trip(db, current_user, trip_id)
    return {"id": str(trip.id), "status": trip.status}


@router.post("/{trip_id}/cancel", response_model=list[RebalanceEventOut])
async def cancel_trip(
    trip_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[RebalanceEventOut]:
    """Cancel a trip as driver and automatically trigger passenger rebalancing."""
    events = await cancel_trip_and_rebalance(db, current_user, trip_id)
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

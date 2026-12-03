"""Passenger ride-request and driver accept/decline endpoints."""

import uuid

from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models import RideRequest, User
from app.schemas.trip import IncomingRequestsResponse, RideRequestCreate, RideRequestOut
from app.services.auth_service import get_current_user
from app.services.trip_service import (
    accept_ride_request,
    decline_ride_request,
    list_incoming_requests,
    request_ride,
)

router = APIRouter(prefix="/ride-requests", tags=["ride-requests"])


@router.get("/incoming", response_model=IncomingRequestsResponse)
async def get_incoming_requests(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> IncomingRequestsResponse:
    """List trips offered by the signed-in driver and incoming passenger seat requests."""
    return await list_incoming_requests(db, current_user)


@router.post("", response_model=RideRequestOut, status_code=status.HTTP_201_CREATED)
async def create_ride_request(
    payload: RideRequestCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> RideRequest:
    """Request a seat on a matched commute trip."""
    return await request_ride(db, current_user, payload)


@router.post("/{request_id}/accept", response_model=RideRequestOut)
async def accept_request(
    request_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> RideRequest:
    """Accept a passenger seat request (driver only)."""
    return await accept_ride_request(db, current_user, request_id)


@router.post("/{request_id}/decline", response_model=RideRequestOut)
async def decline_request(
    request_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> RideRequest:
    """Decline a passenger seat request (driver only)."""
    return await decline_ride_request(db, current_user, request_id)

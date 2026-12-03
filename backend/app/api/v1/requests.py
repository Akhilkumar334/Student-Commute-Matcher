"""Passenger ride-request and driver accept/decline endpoints."""

from typing import Any

from fastapi import APIRouter, Depends, status

from app.core.store import StoreProtocol, get_store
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
    current_user: dict[str, Any] = Depends(get_current_user),
    store: StoreProtocol = Depends(get_store),
) -> IncomingRequestsResponse:
    """List trips offered by the signed-in driver and incoming passenger seat requests."""
    return await list_incoming_requests(store, current_user)


@router.post("", response_model=RideRequestOut, status_code=status.HTTP_201_CREATED)
async def create_ride_request(
    payload: RideRequestCreate,
    current_user: dict[str, Any] = Depends(get_current_user),
    store: StoreProtocol = Depends(get_store),
) -> dict[str, Any]:
    """Request a seat on a matched commute trip."""
    return await request_ride(store, current_user, payload)


@router.post("/{request_id}/accept", response_model=RideRequestOut)
async def accept_request(
    request_id: str,
    current_user: dict[str, Any] = Depends(get_current_user),
    store: StoreProtocol = Depends(get_store),
) -> dict[str, Any]:
    """Accept a passenger seat request (driver only)."""
    return await accept_ride_request(store, current_user, request_id)


@router.post("/{request_id}/decline", response_model=RideRequestOut)
async def decline_request(
    request_id: str,
    current_user: dict[str, Any] = Depends(get_current_user),
    store: StoreProtocol = Depends(get_store),
) -> dict[str, Any]:
    """Decline a passenger seat request (driver only)."""
    return await decline_ride_request(store, current_user, request_id)

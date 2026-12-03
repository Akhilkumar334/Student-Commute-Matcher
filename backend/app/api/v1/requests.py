"""Passenger ride-request and driver accept/decline endpoints."""

from typing import Any

from fastapi import APIRouter, Depends, Request, Response, status

from app.core.cache import apply_http_cache
from app.core.store import StoreProtocol, get_store
from app.schemas.trip import IncomingRequestsResponse, RideRequestCreate, RideRequestOut
from app.services.auth_service import get_current_user
from app.services.trip_service import (
    accept_ride_request,
    cancel_ride_request,
    decline_ride_request,
    list_incoming_requests,
    reopen_ride_request,
    request_ride,
)

router = APIRouter(prefix="/ride-requests", tags=["ride-requests"])


@router.get("/incoming", response_model=IncomingRequestsResponse)
async def get_incoming_requests(
    request: Request,
    response: Response,
    current_user: dict[str, Any] = Depends(get_current_user),
    store: StoreProtocol = Depends(get_store),
) -> Any:
    """List trips offered by the signed-in driver and incoming passenger seat requests."""
    data = await list_incoming_requests(store, current_user)
    return apply_http_cache(
        request,
        response,
        data,
        cache_control="private, max-age=20, stale-while-revalidate=90",
    )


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
    """Decline a passenger seat request or remove an accepted passenger (driver only)."""
    return await decline_ride_request(store, current_user, request_id)


@router.post("/{request_id}/reopen", response_model=RideRequestOut)
async def reopen_request(
    request_id: str,
    current_user: dict[str, Any] = Depends(get_current_user),
    store: StoreProtocol = Depends(get_store),
) -> dict[str, Any]:
    """Move a declined or accepted request back to pending (driver only)."""
    return await reopen_ride_request(store, current_user, request_id)


@router.post("/{request_id}/cancel", response_model=RideRequestOut)
async def cancel_my_request(
    request_id: str,
    current_user: dict[str, Any] = Depends(get_current_user),
    store: StoreProtocol = Depends(get_store),
) -> dict[str, Any]:
    """Withdraw a passenger's own ride request and restore seat capacity if confirmed."""
    return await cancel_ride_request(store, current_user, request_id)

"""Trip disruption rebalancing and notification endpoints."""

from typing import Any

from fastapi import APIRouter, Depends, Request, Response

from app.core.cache import apply_http_cache
from app.core.store import StoreProtocol, get_store
from app.schemas.rebalance import (
    NotificationOut,
    RebalanceAcceptRequest,
    RebalanceEventOut,
)
from app.services.auth_service import get_current_user
from app.services.rebalance_service import (
    accept_rebalance_event,
    list_notifications,
    list_rebalance_events,
    mark_notifications_read,
)

router = APIRouter(prefix="/rebalance", tags=["rebalance"])


@router.get("/events", response_model=list[RebalanceEventOut])
async def get_rebalance_events(
    request: Request,
    response: Response,
    current_user: dict[str, Any] = Depends(get_current_user),
    store: StoreProtocol = Depends(get_store),
) -> Any:
    """List pending and completed disruption rebalance events for the current student."""
    events = await list_rebalance_events(store, current_user)
    return apply_http_cache(
        request,
        response,
        events,
        cache_control="private, max-age=30, stale-while-revalidate=120",
    )


@router.post("/events/{event_id}/accept", response_model=RebalanceEventOut)
async def accept_rebalance(
    event_id: str,
    payload: RebalanceAcceptRequest,
    current_user: dict[str, Any] = Depends(get_current_user),
    store: StoreProtocol = Depends(get_store),
) -> RebalanceEventOut:
    """Accept an alternate trip from a rebalance event and atomically reassign the seat."""
    return await accept_rebalance_event(store, current_user, event_id, payload.selected_trip_id)


@router.get("/notifications", response_model=list[NotificationOut])
async def get_notifications(
    request: Request,
    response: Response,
    current_user: dict[str, Any] = Depends(get_current_user),
    store: StoreProtocol = Depends(get_store),
) -> Any:
    """List notifications for the header bell icon."""
    items = await list_notifications(store, current_user)
    return apply_http_cache(
        request,
        response,
        items,
        cache_control="private, max-age=30, stale-while-revalidate=120",
    )


@router.post("/notifications/read")
async def read_all_notifications(
    current_user: dict[str, Any] = Depends(get_current_user),
    store: StoreProtocol = Depends(get_store),
) -> dict[str, int]:
    """Mark all unread notifications as read."""
    updated = await mark_notifications_read(store, current_user)
    return {"marked_read": updated}

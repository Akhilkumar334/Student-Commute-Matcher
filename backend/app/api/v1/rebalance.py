"""Trip disruption rebalancing and notification endpoints."""

from typing import Any

from fastapi import APIRouter, Depends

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
)

router = APIRouter(prefix="/rebalance", tags=["rebalance"])


@router.get("/events", response_model=list[RebalanceEventOut])
async def get_rebalance_events(
    current_user: dict[str, Any] = Depends(get_current_user),
    store: StoreProtocol = Depends(get_store),
) -> list[RebalanceEventOut]:
    """List pending and completed disruption rebalance events for the current student."""
    return await list_rebalance_events(store, current_user)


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
    current_user: dict[str, Any] = Depends(get_current_user),
    store: StoreProtocol = Depends(get_store),
) -> list[dict[str, Any]]:
    """List notifications for the header bell icon."""
    return await list_notifications(store, current_user)

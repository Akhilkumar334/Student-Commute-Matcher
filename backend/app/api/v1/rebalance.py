"""Trip disruption rebalancing and notification endpoints."""

import uuid

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models import Notification, User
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
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[RebalanceEventOut]:
    """List pending and completed disruption rebalance events for the current student."""
    return await list_rebalance_events(db, current_user)


@router.post("/events/{event_id}/accept", response_model=RebalanceEventOut)
async def accept_rebalance(
    event_id: uuid.UUID,
    payload: RebalanceAcceptRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> RebalanceEventOut:
    """Accept an alternate trip from a rebalance event and atomically reassign the seat."""
    return await accept_rebalance_event(db, current_user, event_id, payload.selected_trip_id)


@router.get("/notifications", response_model=list[NotificationOut])
async def get_notifications(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[Notification]:
    """List notifications for the header bell icon."""
    return await list_notifications(db, current_user)

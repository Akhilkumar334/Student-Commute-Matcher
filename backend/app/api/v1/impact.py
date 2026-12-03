"""Home dashboard and CO2 / cost-savings analytics endpoints."""

from typing import Any

from fastapi import APIRouter, Depends, Query

from app.core.store import StoreProtocol, get_store
from app.schemas.impact import CommunityImpactOut, HomeDashboardOut, ImpactSummaryOut
from app.services.auth_service import get_current_user
from app.services.impact_service import (
    get_community_impact,
    get_home_dashboard,
    get_impact_summary,
)

router = APIRouter(tags=["impact"])


@router.get("/dashboard/home", response_model=HomeDashboardOut)
async def home_dashboard(
    current_user: dict[str, Any] = Depends(get_current_user),
    store: StoreProtocol = Depends(get_store),
) -> HomeDashboardOut:
    """Return personalized Home commute summary, top live match, and quick impact."""
    return await get_home_dashboard(store, current_user)


@router.get("/impact/summary", response_model=ImpactSummaryOut)
async def impact_summary(
    weeks: int = Query(default=8, ge=1, le=26),
    current_user: dict[str, Any] = Depends(get_current_user),
    store: StoreProtocol = Depends(get_store),
) -> ImpactSummaryOut:
    """Return personal cost savings, CO2 avoided, distance avoided, and weekly series."""
    return await get_impact_summary(store, current_user, weeks=weeks)


@router.get("/impact/community", response_model=CommunityImpactOut)
async def community_impact(
    current_user: dict[str, Any] = Depends(get_current_user),
    store: StoreProtocol = Depends(get_store),
) -> CommunityImpactOut:
    """Return campus-wide community savings and CO2 totals."""
    return await get_community_impact(store, current_user["campus_name"])

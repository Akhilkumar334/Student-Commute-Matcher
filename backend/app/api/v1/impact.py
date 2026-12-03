"""Home dashboard and CO2 / cost-savings analytics endpoints."""

from typing import Any

from fastapi import APIRouter, Depends, Query, Request, Response

from app.core.cache import apply_http_cache
from app.core.constants import DEFAULT_CAMPUS_NAME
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
    request: Request,
    response: Response,
    current_user: dict[str, Any] = Depends(get_current_user),
    store: StoreProtocol = Depends(get_store),
) -> Any:
    """Return personalized Home commute summary, top live match, and quick impact."""
    data = await get_home_dashboard(store, current_user)
    return apply_http_cache(
        request,
        response,
        data,
        cache_control="private, max-age=30, stale-while-revalidate=120",
    )


@router.get("/impact/summary", response_model=ImpactSummaryOut)
async def impact_summary(
    request: Request,
    response: Response,
    weeks: int = Query(default=8, ge=1, le=26),
    current_user: dict[str, Any] = Depends(get_current_user),
    store: StoreProtocol = Depends(get_store),
) -> Any:
    """Return personal cost savings, CO2 avoided, distance avoided, and weekly series."""
    data = await get_impact_summary(store, current_user, weeks=weeks)
    return apply_http_cache(
        request,
        response,
        data,
        cache_control="private, max-age=120, stale-while-revalidate=600",
    )


@router.get("/impact/community", response_model=CommunityImpactOut)
async def community_impact(
    request: Request,
    response: Response,
    campus: str = Query(default=DEFAULT_CAMPUS_NAME),
    store: StoreProtocol = Depends(get_store),
) -> Any:
    """Return campus-wide community savings and CO2 totals (Edge CDN cacheable)."""
    data = await get_community_impact(store, campus)
    return apply_http_cache(
        request,
        response,
        data,
        cache_control="public, max-age=60, s-maxage=300, stale-while-revalidate=600",
        vary="Accept-Encoding",
    )

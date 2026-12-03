"""Home dashboard and CO2 / cost-savings analytics endpoints."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models import User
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
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> HomeDashboardOut:
    """Return personalized Home commute summary, top live match, and quick impact."""
    return await get_home_dashboard(db, current_user)


@router.get("/impact/summary", response_model=ImpactSummaryOut)
async def impact_summary(
    weeks: int = Query(default=8, ge=1, le=26),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ImpactSummaryOut:
    """Return personal cost savings, CO2 avoided, distance avoided, and weekly series."""
    return await get_impact_summary(db, current_user, weeks=weeks)


@router.get("/impact/community", response_model=CommunityImpactOut)
async def community_impact(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> CommunityImpactOut:
    """Return campus-wide community savings and CO2 totals."""
    return await get_community_impact(db, current_user.campus_name)

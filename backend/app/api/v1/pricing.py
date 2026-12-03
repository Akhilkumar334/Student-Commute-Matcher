"""Dynamic fare quote API endpoint for Bike vs. Car per-km pricing."""

from fastapi import APIRouter

from app.schemas.pricing import PricingBreakdownOut, PricingQuoteRequest
from app.services.pricing_service import get_pricing_quote

router = APIRouter(prefix="/pricing", tags=["pricing"])


@router.post("/quote", response_model=PricingBreakdownOut)
async def compute_pricing_quote(payload: PricingQuoteRequest) -> PricingBreakdownOut:
    """Return itemized Bike vs. Car fare breakdown from distance, terrain, and weather."""
    return await get_pricing_quote(payload)

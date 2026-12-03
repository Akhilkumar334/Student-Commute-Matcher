"""Aggregate API v1 router."""

from fastapi import APIRouter

from app.api.v1 import (
    admin,
    auth,
    feedback,
    health,
    impact,
    matches,
    pricing,
    rebalance,
    requests,
    trips,
    users,
    wallet,
)

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(users.router)
api_router.include_router(wallet.router)
api_router.include_router(pricing.router)
api_router.include_router(matches.router)
api_router.include_router(trips.router)
api_router.include_router(requests.router)
api_router.include_router(rebalance.router)
api_router.include_router(impact.router)
api_router.include_router(feedback.router)
api_router.include_router(admin.router)

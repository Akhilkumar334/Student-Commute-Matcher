"""Healthcheck endpoint."""

from fastapi import APIRouter, Depends

from app.core.store import StoreProtocol, get_store

router = APIRouter(tags=["health"])


@router.get("/health")
async def healthcheck(store: StoreProtocol = Depends(get_store)) -> dict[str, str]:
    """Verify API availability and Cloud Firestore connectivity."""
    await store.ping()
    return {"status": "ok", "database": "firestore"}

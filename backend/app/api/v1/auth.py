"""Firebase session synchronization and current-user endpoints."""

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.security import HTTPAuthorizationCredentials

from app.core.cache import apply_http_cache
from app.core.firebase import verify_firebase_token
from app.core.store import StoreProtocol, get_store
from app.schemas.user import AuthSessionRequest, UserOut
from app.services.auth_service import (
    bearer_scheme,
    get_current_user,
    get_or_create_user_from_identity,
)

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/session", response_model=UserOut)
async def sync_session(
    payload: AuthSessionRequest | None = None,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    store: StoreProtocol = Depends(get_store),
) -> dict[str, Any]:
    """Verify Firebase ID token (or dev preview token) and return/provision Firestore user."""
    if credentials is None or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing authentication token",
        )
    identity = await verify_firebase_token(credentials.credentials)
    return await get_or_create_user_from_identity(store, identity, overrides=payload)


@router.get("/me", response_model=UserOut)
async def get_me(
    request: Request,
    response: Response,
    current_user: dict[str, Any] = Depends(get_current_user),
) -> Any:
    """Return the authenticated student's profile, commute preferences, and vehicles."""
    return apply_http_cache(
        request,
        response,
        current_user,
        cache_control="private, max-age=120, stale-while-revalidate=600",
    )

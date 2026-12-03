"""Firebase session synchronization and current-user endpoints."""

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.firebase import verify_firebase_token
from app.models import User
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
    db: AsyncSession = Depends(get_db),
) -> User:
    """Verify Firebase ID token (or dev preview token) and return/provision PostgreSQL user."""
    if credentials is None or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing authentication token",
        )
    identity = await verify_firebase_token(credentials.credentials)
    return await get_or_create_user_from_identity(db, identity, overrides=payload)


@router.get("/me", response_model=UserOut)
async def get_me(current_user: User = Depends(get_current_user)) -> User:
    """Return the authenticated student's profile, commute preferences, and vehicles."""
    return current_user

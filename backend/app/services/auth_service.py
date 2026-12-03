"""Authentication and user-provisioning services backed by Firebase + PostgreSQL."""

from __future__ import annotations

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.database import get_db
from app.core.firebase import FirebaseIdentity, verify_firebase_token
from app.models import CommutePreference, User
from app.schemas.user import AuthSessionRequest

bearer_scheme = HTTPBearer(auto_error=False)


def compute_initials(full_name: str) -> str:
    """Derive 1-2 uppercase initials from a student's full name."""
    parts = [p for p in full_name.strip().split() if p]
    if not parts:
        return "ST"
    if len(parts) == 1:
        return parts[0][:2].upper()
    return f"{parts[0][0]}{parts[-1][0]}".upper()


async def _load_user_with_relations(db: AsyncSession, user_id) -> User:
    stmt = (
        select(User)
        .options(selectinload(User.commute_preference), selectinload(User.vehicles))
        .where(User.id == user_id)
    )
    result = await db.execute(stmt)
    return result.scalar_one()


async def get_or_create_user_from_identity(
    db: AsyncSession,
    identity: FirebaseIdentity,
    overrides: AuthSessionRequest | None = None,
) -> User:
    """Find an existing PostgreSQL user by Firebase UID/email/phone or provision a new one."""
    user: User | None = None

    stmt = (
        select(User)
        .options(selectinload(User.commute_preference), selectinload(User.vehicles))
        .where(User.firebase_uid == identity.uid)
    )
    user = (await db.execute(stmt)).scalar_one_or_none()

    if user is None and identity.email:
        stmt = (
            select(User)
            .options(selectinload(User.commute_preference), selectinload(User.vehicles))
            .where(User.email == identity.email)
        )
        user = (await db.execute(stmt)).scalar_one_or_none()

    if user is None and identity.phone:
        stmt = (
            select(User)
            .options(selectinload(User.commute_preference), selectinload(User.vehicles))
            .where(User.phone == identity.phone)
        )
        user = (await db.execute(stmt)).scalar_one_or_none()

    if user is None:
        full_name = (
            (overrides.full_name if overrides and overrides.full_name else None)
            or identity.name
            or "Aditya Sharma"
        )
        campus_name = (
            overrides.campus_name if overrides and overrides.campus_name else "RBU Campus"
        )
        home_area = (
            overrides.home_area if overrides and overrides.home_area else "Palampur"
        )
        user = User(
            firebase_uid=identity.uid,
            full_name=full_name,
            initials=compute_initials(full_name),
            email=identity.email,
            phone=identity.phone,
            campus_name=campus_name,
            home_area=home_area,
            is_verified=True,
            auth_provider=identity.provider,
            avatar_tone="green",
        )
        db.add(user)
        await db.flush()

        pref = CommutePreference(
            user_id=user.id,
            default_origin=home_area,
            origin_landmark="Near Neugal Café",
            default_destination=campus_name,
            dest_gate="Main Gate",
        )
        db.add(pref)
        await db.commit()
        return await _load_user_with_relations(db, user.id)

    updated = False
    if not user.firebase_uid:
        user.firebase_uid = identity.uid
        updated = True
    if overrides:
        if overrides.full_name:
            user.full_name = overrides.full_name
            user.initials = compute_initials(overrides.full_name)
            updated = True
        if overrides.campus_name:
            user.campus_name = overrides.campus_name
            updated = True
        if overrides.home_area:
            user.home_area = overrides.home_area
            updated = True
    if user.commute_preference is None:
        db.add(
            CommutePreference(
                user_id=user.id,
                default_origin=user.home_area,
                default_destination=user.campus_name,
            )
        )
        updated = True
    if updated:
        await db.commit()
        return await _load_user_with_relations(db, user.id)

    return user


async def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: AsyncSession = Depends(get_db),
) -> User:
    """FastAPI dependency validating the Bearer Firebase token and loading the DB user."""
    if credentials is None or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing authentication token",
        )
    identity = await verify_firebase_token(credentials.credentials)
    return await get_or_create_user_from_identity(db, identity)

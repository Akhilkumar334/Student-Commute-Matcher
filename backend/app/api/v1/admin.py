"""Admin verification, feedback review, and driver suspension/ban endpoints."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.database import get_db
from app.models import RideFeedback, User
from app.schemas.feedback import FeedbackOut
from app.schemas.user import AdminModerationAction, AdminVerificationDecision, UserOut
from app.services.auth_service import get_current_user

router = APIRouter(prefix="/admin", tags=["admin"])


async def _get_target_user(db: AsyncSession, user_id: uuid.UUID) -> User:
    stmt = (
        select(User)
        .options(selectinload(User.commute_preference), selectinload(User.vehicles))
        .where(User.id == user_id)
    )
    user = (await db.execute(stmt)).scalar_one_or_none()
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    return user


@router.get("/users", response_model=list[UserOut])
async def admin_list_users(
    filter_by: str = Query("all", pattern="^(all|pending|flagged|verified|suspended)$"),
    _current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[User]:
    """List users for admin verification and moderation review."""
    stmt = (
        select(User)
        .options(selectinload(User.commute_preference), selectinload(User.vehicles))
        .order_by(User.created_at.desc())
    )
    users = list((await db.execute(stmt)).scalars().all())

    if filter_by == "pending":
        return [
            u
            for u in users
            if u.student_verification_status == "pending"
            or u.driver_verification_status == "pending"
        ]
    if filter_by == "flagged":
        return [u for u in users if u.negative_report_count >= 10]
    if filter_by == "verified":
        return [u for u in users if u.driver_verification_status == "verified"]
    if filter_by == "suspended":
        return [u for u in users if u.is_suspended or u.is_banned]
    return users


@router.post("/users/{user_id}/verify-student", response_model=UserOut)
async def admin_verify_student(
    user_id: uuid.UUID,
    payload: AdminVerificationDecision,
    _current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> User:
    """Approve or reject a user's college student ID verification."""
    target = await _get_target_user(db, user_id)
    target.student_verification_status = payload.decision
    target.student_rejection_reason = (
        payload.reason.strip() if payload.decision == "rejected" and payload.reason else None
    )
    if payload.decision == "verified":
        target.is_verified = True
    await db.commit()
    return await _get_target_user(db, user_id)


@router.post("/users/{user_id}/verify-driver", response_model=UserOut)
async def admin_verify_driver(
    user_id: uuid.UUID,
    payload: AdminVerificationDecision,
    _current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> User:
    """Approve or reject a user's driving licence and vehicle verification."""
    target = await _get_target_user(db, user_id)
    target.driver_verification_status = payload.decision
    target.driver_rejection_reason = (
        payload.reason.strip() if payload.decision == "rejected" and payload.reason else None
    )
    await db.commit()
    return await _get_target_user(db, user_id)


@router.get("/users/{user_id}/feedback", response_model=list[FeedbackOut])
async def admin_get_user_feedback(
    user_id: uuid.UUID,
    _current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[FeedbackOut]:
    """Review all feedback and negative reports for a driver."""
    rows = (
        await db.execute(
            select(RideFeedback, User)
            .join(User, User.id == RideFeedback.passenger_id)
            .where(RideFeedback.driver_id == user_id)
            .order_by(RideFeedback.created_at.desc())
        )
    ).all()
    return [
        FeedbackOut(
            id=fb.id,
            trip_id=fb.trip_id,
            driver_id=fb.driver_id,
            passenger_id=fb.passenger_id,
            passenger_name=passenger.full_name,
            passenger_initials=passenger.initials,
            rating=fb.rating,
            comment=fb.comment,
            is_negative_report=fb.is_negative_report,
            report_reason=fb.report_reason,
            created_at=fb.created_at,
        )
        for fb, passenger in rows
    ]


@router.post("/users/{user_id}/moderation", response_model=UserOut)
async def admin_moderate_driver(
    user_id: uuid.UUID,
    payload: AdminModerationAction,
    _current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> User:
    """Suspend, permanently ban, or reinstate a driver account."""
    target = await _get_target_user(db, user_id)
    if payload.action == "suspend":
        target.is_suspended = True
        target.is_banned = False
        target.suspension_reason = payload.reason or "Suspended by admin after negative feedback review."
    elif payload.action == "ban":
        target.is_suspended = True
        target.is_banned = True
        target.suspension_reason = payload.reason or "Banned by admin due to repeated negative feedback."
    else:
        target.is_suspended = False
        target.is_banned = False
        target.suspension_reason = None

    await db.commit()
    return await _get_target_user(db, user_id)

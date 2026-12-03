"""Ride feedback, star ratings, and negative report endpoints."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models import RideFeedback, Trip, User
from app.schemas.feedback import FeedbackCreate, FeedbackOut
from app.services.auth_service import get_current_user

router = APIRouter(prefix="/feedback", tags=["feedback"])


@router.post("", response_model=FeedbackOut, status_code=status.HTTP_201_CREATED)
async def submit_feedback(
    payload: FeedbackCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> FeedbackOut:
    """Submit a rating, review, and optional negative report for a completed ride."""
    trip = (await db.execute(select(Trip).where(Trip.id == payload.trip_id))).scalar_one_or_none()
    if trip is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trip not found")
    if trip.driver_id == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Drivers cannot submit feedback for their own trip",
        )

    existing = (
        await db.execute(
            select(RideFeedback).where(
                RideFeedback.trip_id == trip.id,
                RideFeedback.passenger_id == current_user.id,
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You have already submitted feedback for this trip",
        )

    is_negative = payload.is_negative_report or payload.rating <= 2
    feedback = RideFeedback(
        trip_id=trip.id,
        driver_id=trip.driver_id,
        passenger_id=current_user.id,
        rating=payload.rating,
        comment=payload.comment.strip(),
        is_negative_report=is_negative,
        report_reason=payload.report_reason.strip() if payload.report_reason else None,
    )
    db.add(feedback)
    await db.flush()

    # Recompute driver aggregate ratings and negative report count
    driver = (await db.execute(select(User).where(User.id == trip.driver_id))).scalar_one()
    stats = (
        await db.execute(
            select(
                func.count(RideFeedback.id),
                func.avg(RideFeedback.rating),
            ).where(RideFeedback.driver_id == driver.id)
        )
    ).one()
    neg_count = (
        await db.execute(
            select(func.count(RideFeedback.id)).where(
                RideFeedback.driver_id == driver.id,
                RideFeedback.is_negative_report.is_(True),
            )
        )
    ).scalar_one()

    driver.rating_count = int(stats[0] or 0)
    driver.rating_avg = round(float(stats[1] or 0.0), 2)
    driver.negative_report_count = int(neg_count or 0)

    await db.commit()
    await db.refresh(feedback)

    return FeedbackOut(
        id=feedback.id,
        trip_id=feedback.trip_id,
        driver_id=feedback.driver_id,
        passenger_id=feedback.passenger_id,
        passenger_name=current_user.full_name,
        passenger_initials=current_user.initials,
        rating=feedback.rating,
        comment=feedback.comment,
        is_negative_report=feedback.is_negative_report,
        report_reason=feedback.report_reason,
        created_at=feedback.created_at,
    )


@router.get("/driver/{driver_id}", response_model=list[FeedbackOut])
async def list_driver_feedback(
    driver_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
) -> list[FeedbackOut]:
    """Return all passenger feedback entries for a driver."""
    rows = (
        await db.execute(
            select(RideFeedback, User)
            .join(User, User.id == RideFeedback.passenger_id)
            .where(RideFeedback.driver_id == driver_id)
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

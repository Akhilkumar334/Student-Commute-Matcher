"""Ride feedback, star ratings, and negative report endpoints."""

from __future__ import annotations

import uuid
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status

from app.core.store import StoreProtocol, get_store, parse_dt, utc_now_iso
from app.schemas.feedback import FeedbackCreate, FeedbackOut
from app.services.auth_service import get_current_user

router = APIRouter(prefix="/feedback", tags=["feedback"])


def build_feedback_out(
    fb: dict[str, Any],
    passenger: dict[str, Any] | None = None,
) -> FeedbackOut:
    """Convert a feedback document and optional passenger user document into FeedbackOut."""
    p_name = fb.get("passenger_name") or (passenger["full_name"] if passenger else "Student")
    p_initials = fb.get("passenger_initials") or (passenger["initials"] if passenger else "ST")
    return FeedbackOut(
        id=fb["id"],
        trip_id=fb["trip_id"],
        driver_id=fb["driver_id"],
        passenger_id=fb["passenger_id"],
        passenger_name=p_name,
        passenger_initials=p_initials,
        rating=int(fb["rating"]),
        comment=fb.get("comment", ""),
        is_negative_report=bool(fb.get("is_negative_report", False)),
        report_reason=fb.get("report_reason"),
        created_at=parse_dt(fb["created_at"]),
    )


async def list_driver_feedback_items(
    store: StoreProtocol,
    driver_id: str,
) -> list[FeedbackOut]:
    """Fetch and sort all feedback items for a driver newest-first without full user scans."""
    fb_docs = await store.query_where(
        "feedback",
        filters=[("driver_id", "==", driver_id)],
        order_by="created_at",
        descending=True,
        limit=50,
    )
    missing_ids = [
        f["passenger_id"] for f in fb_docs if not f.get("passenger_name")
    ]
    users_by_id = await store.get_docs_batch("users", missing_ids)
    return [build_feedback_out(fb, users_by_id.get(fb["passenger_id"])) for fb in fb_docs]


@router.post("", response_model=FeedbackOut, status_code=status.HTTP_201_CREATED)
async def submit_feedback(
    payload: FeedbackCreate,
    current_user: dict[str, Any] = Depends(get_current_user),
    store: StoreProtocol = Depends(get_store),
) -> FeedbackOut:
    """Submit a rating, review, and optional negative report for a completed ride."""
    trip = await store.get_doc("trips", payload.trip_id)
    if trip is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trip not found")
    if trip.get("driver_id") == current_user["id"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Drivers cannot submit feedback for their own trip",
        )

    existing_for_trip = await store.query_eq("feedback", "trip_id", trip["id"])
    if any(f.get("passenger_id") == current_user["id"] for f in existing_for_trip):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You have already submitted feedback for this trip",
        )

    is_negative = payload.is_negative_report or payload.rating <= 2
    fb_id = str(uuid.uuid4())
    fb_doc: dict[str, Any] = {
        "id": fb_id,
        "trip_id": trip["id"],
        "driver_id": trip["driver_id"],
        "passenger_id": current_user["id"],
        "passenger_name": current_user["full_name"],
        "passenger_initials": current_user["initials"],
        "rating": payload.rating,
        "comment": payload.comment.strip(),
        "is_negative_report": is_negative,
        "report_reason": payload.report_reason.strip() if payload.report_reason else None,
        "created_at": utc_now_iso(),
    }
    await store.set_doc("feedback", fb_id, fb_doc)

    # Recompute driver aggregate ratings and negative report count
    driver_feedbacks = await store.query_eq("feedback", "driver_id", trip["driver_id"])
    rating_count = len(driver_feedbacks)
    rating_avg = (
        round(sum(int(f["rating"]) for f in driver_feedbacks) / rating_count, 2)
        if rating_count
        else 0.0
    )
    neg_count = sum(1 for f in driver_feedbacks if f.get("is_negative_report"))
    await store.update_doc(
        "users",
        trip["driver_id"],
        {
            "rating_count": rating_count,
            "rating_avg": rating_avg,
            "negative_report_count": neg_count,
        },
    )

    return build_feedback_out(fb_doc, current_user)


@router.get("/driver/{driver_id}", response_model=list[FeedbackOut])
async def list_driver_feedback(
    driver_id: str,
    _current_user: dict[str, Any] = Depends(get_current_user),
    store: StoreProtocol = Depends(get_store),
) -> list[FeedbackOut]:
    """Return all passenger feedback entries for a driver."""
    return await list_driver_feedback_items(store, driver_id)

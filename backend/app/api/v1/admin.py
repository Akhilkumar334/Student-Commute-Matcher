"""Admin verification, feedback review, and driver suspension/ban endpoints."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.api.v1.feedback import list_driver_feedback_items
from app.core.store import StoreProtocol, get_store, parse_dt
from app.schemas.feedback import FeedbackOut
from app.schemas.user import AdminModerationAction, AdminVerificationDecision, UserOut
from app.services.auth_service import apply_effective_role, require_admin

router = APIRouter(prefix="/admin", tags=["admin"])


async def _get_target_user(store: StoreProtocol, user_id: str) -> dict[str, Any]:
    user = await store.get_doc("users", user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    return user


@router.get("/users", response_model=list[UserOut])
async def admin_list_users(
    filter_by: str = Query("all", pattern="^(all|pending|flagged|verified|suspended)$"),
    limit: int = Query(50, ge=1, le=200),
    _admin_user: dict[str, Any] = Depends(require_admin),
    store: StoreProtocol = Depends(get_store),
) -> list[dict[str, Any]]:
    """List users for admin verification and moderation review using indexed queries."""
    if filter_by == "pending":
        stu_pending = await store.query_eq("users", "student_verification_status", "pending")
        drv_pending = await store.query_eq("users", "driver_verification_status", "pending")
        merged = {u["id"]: u for u in [*stu_pending, *drv_pending]}
        users = list(merged.values())
    elif filter_by == "flagged":
        users = await store.query_where(
            "users",
            filters=[("negative_report_count", ">=", 10)],
            order_by="negative_report_count",
            descending=True,
            limit=limit,
        )
    elif filter_by == "verified":
        users = await store.query_where(
            "users",
            filters=[("driver_verification_status", "==", "verified")],
            order_by="created_at",
            descending=True,
            limit=limit,
        )
    elif filter_by == "suspended":
        susp = await store.query_eq("users", "is_suspended", True)
        banned = await store.query_eq("users", "is_banned", True)
        merged = {u["id"]: u for u in [*susp, *banned]}
        users = list(merged.values())
    else:
        users = await store.query_where(
            "users", order_by="created_at", descending=True, limit=limit
        )

    users.sort(key=lambda u: parse_dt(u["created_at"]), reverse=True)
    return [apply_effective_role(u) for u in users[:limit]]


@router.post("/users/{user_id}/verify-student", response_model=UserOut)
async def admin_verify_student(
    user_id: str,
    payload: AdminVerificationDecision,
    _admin_user: dict[str, Any] = Depends(require_admin),
    store: StoreProtocol = Depends(get_store),
) -> dict[str, Any]:
    """Approve or reject a user's college student ID verification."""
    await _get_target_user(store, user_id)
    updates: dict[str, Any] = {
        "student_verification_status": payload.decision,
        "student_rejection_reason": (
            payload.reason.strip() if payload.decision == "rejected" and payload.reason else None
        ),
    }
    if payload.decision == "verified":
        updates["is_verified"] = True
    return await store.update_doc("users", user_id, updates)


@router.post("/users/{user_id}/verify-driver", response_model=UserOut)
async def admin_verify_driver(
    user_id: str,
    payload: AdminVerificationDecision,
    _admin_user: dict[str, Any] = Depends(require_admin),
    store: StoreProtocol = Depends(get_store),
) -> dict[str, Any]:
    """Approve or reject a user's driving licence and vehicle verification."""
    await _get_target_user(store, user_id)
    updates: dict[str, Any] = {
        "driver_verification_status": payload.decision,
        "driver_rejection_reason": (
            payload.reason.strip() if payload.decision == "rejected" and payload.reason else None
        ),
    }
    return await store.update_doc("users", user_id, updates)


@router.get("/users/{user_id}/feedback", response_model=list[FeedbackOut])
async def admin_get_user_feedback(
    user_id: str,
    _admin_user: dict[str, Any] = Depends(require_admin),
    store: StoreProtocol = Depends(get_store),
) -> list[FeedbackOut]:
    """Review all feedback and negative reports for a driver."""
    return await list_driver_feedback_items(store, user_id)


@router.post("/users/{user_id}/moderation", response_model=UserOut)
async def admin_moderate_driver(
    user_id: str,
    payload: AdminModerationAction,
    _admin_user: dict[str, Any] = Depends(require_admin),
    store: StoreProtocol = Depends(get_store),
) -> dict[str, Any]:
    """Suspend, permanently ban, or reinstate a driver account."""
    await _get_target_user(store, user_id)
    if payload.action == "suspend":
        updates = {
            "is_suspended": True,
            "is_banned": False,
            "suspension_reason": payload.reason or "Suspended by admin after negative feedback review.",
        }
    elif payload.action == "ban":
        updates = {
            "is_suspended": True,
            "is_banned": True,
            "suspension_reason": payload.reason or "Banned by admin due to repeated negative feedback.",
        }
    else:
        updates = {
            "is_suspended": False,
            "is_banned": False,
            "suspension_reason": None,
        }

    return await store.update_doc("users", user_id, updates)

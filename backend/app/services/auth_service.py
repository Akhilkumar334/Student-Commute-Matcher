"""Authentication and user-provisioning services backed by Firebase Auth + Firestore."""

from __future__ import annotations

import uuid
from typing import Any

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.firebase import FirebaseIdentity, verify_firebase_token
from app.core.store import StoreProtocol, get_store, utc_now_iso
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


def default_commute_preference(home_area: str, campus_name: str) -> dict[str, Any]:
    """Return default daily commute preference document."""
    return {
        "default_origin": home_area,
        "origin_landmark": "Near Neugal Café",
        "origin_lat": 32.1109,
        "origin_lng": 76.5363,
        "default_destination": campus_name,
        "dest_gate": "Main Gate",
        "dest_lat": 32.1850,
        "dest_lng": 76.3950,
        "default_departure_time": "08:00:00",
        "max_detour_km": 2.0,
        "pickup_flexibility_min": 10,
    }


async def get_or_create_user_from_identity(
    store: StoreProtocol,
    identity: FirebaseIdentity,
    overrides: AuthSessionRequest | None = None,
) -> dict[str, Any]:
    """Find an existing Firestore user by Firebase UID/email/phone or provision a new one."""
    user: dict[str, Any] | None = None

    by_uid = await store.query_eq("users", "firebase_uid", identity.uid)
    if by_uid:
        user = by_uid[0]

    if user is None and identity.email:
        by_email = await store.query_eq("users", "email", identity.email)
        if by_email:
            user = by_email[0]

    if user is None and identity.phone:
        by_phone = await store.query_eq("users", "phone", identity.phone)
        if by_phone:
            user = by_phone[0]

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
        user_id = str(uuid.uuid4())
        user_doc: dict[str, Any] = {
            "id": user_id,
            "firebase_uid": identity.uid,
            "full_name": full_name,
            "initials": compute_initials(full_name),
            "email": identity.email,
            "phone": identity.phone,
            "campus_name": campus_name,
            "home_area": home_area,
            "department": None,
            "academic_year": None,
            "bio": None,
            "is_verified": True,
            "role": "user",
            "student_id_number": None,
            "student_id_image_path": None,
            "student_verification_status": "unverified",
            "student_rejection_reason": None,
            "driving_license_number": None,
            "driver_license_image_path": None,
            "vehicle_rc_image_path": None,
            "driver_verification_status": "unverified",
            "driver_rejection_reason": None,
            "is_suspended": False,
            "is_banned": False,
            "suspension_reason": None,
            "negative_report_count": 0,
            "rating_avg": 0.0,
            "rating_count": 0,
            "auth_provider": identity.provider,
            "avatar_tone": "green",
            "shared_trips_count": 0,
            "fcm_token": None,
            "commute_preference": default_commute_preference(home_area, campus_name),
            "vehicles": [],
            "created_at": utc_now_iso(),
        }
        return await store.set_doc("users", user_id, user_doc)

    updates: dict[str, Any] = {}
    if not user.get("firebase_uid"):
        updates["firebase_uid"] = identity.uid
    if overrides:
        if overrides.full_name:
            updates["full_name"] = overrides.full_name
            updates["initials"] = compute_initials(overrides.full_name)
        if overrides.campus_name:
            updates["campus_name"] = overrides.campus_name
        if overrides.home_area:
            updates["home_area"] = overrides.home_area
    if not user.get("commute_preference"):
        updates["commute_preference"] = default_commute_preference(
            user.get("home_area", "Palampur"),
            user.get("campus_name", "RBU Campus"),
        )
    if "vehicles" not in user:
        updates["vehicles"] = []

    if updates:
        return await store.update_doc("users", user["id"], updates)
    return user


async def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    store: StoreProtocol = Depends(get_store),
) -> dict[str, Any]:
    """FastAPI dependency validating the Bearer Firebase token and loading the Firestore user."""
    if credentials is None or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing authentication token",
        )
    identity = await verify_firebase_token(credentials.credentials)
    return await get_or_create_user_from_identity(store, identity)

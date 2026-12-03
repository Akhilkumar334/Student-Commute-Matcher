"""Authentication and user-provisioning services backed by Firebase Auth + Firestore."""

from __future__ import annotations

import uuid
from typing import Any

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.config import get_settings
from app.core.constants import (
    DEFAULT_DEST_LAT,
    DEFAULT_DEST_LNG,
    DEFAULT_ORIGIN_LAT,
    DEFAULT_ORIGIN_LNG,
)
from app.core.firebase import FirebaseIdentity, verify_firebase_token
from app.core.store import StoreProtocol, get_store, utc_now_iso
from app.schemas.user import AuthSessionRequest

bearer_scheme = HTTPBearer(auto_error=False)


def get_configured_admin_identifiers() -> set[str]:
    """Return normalized admin IDs/emails configured via ADMIN_IDS or ADMIN_EMAILS."""
    settings = get_settings()
    return {
        item.strip().lower()
        for item in (*settings.ADMIN_IDS, *settings.ADMIN_EMAILS)
        if item and item.strip()
    }


def is_admin_user(user: dict[str, Any]) -> bool:
    """Return True if the user matches configured admin IDs/emails (or fallback admin role)."""
    configured = get_configured_admin_identifiers()
    if configured:
        candidates = (
            user.get("id"),
            user.get("firebase_uid"),
            user.get("email"),
        )
        return any(
            isinstance(val, str) and val.strip().lower() in configured
            for val in candidates
        )
    return user.get("role") == "admin"


def apply_effective_role(user: dict[str, Any]) -> dict[str, Any]:
    """Return a copy of the user dict with effective admin/user role applied."""
    effective_role = "admin" if is_admin_user(user) else "user"
    if user.get("role") == effective_role:
        return user
    return {**user, "role": effective_role}


def compute_initials(full_name: str) -> str:
    """Derive 1-2 uppercase initials from a student's full name."""
    parts = [p for p in full_name.strip().split() if p]
    if not parts:
        return "ST"
    if len(parts) == 1:
        return parts[0][:2].upper()
    return f"{parts[0][0]}{parts[-1][0]}".upper()


def derive_fallback_name(identity: FirebaseIdentity) -> str:
    """Derive a clean display name when Firebase omits displayName (e.g., Phone OTP)."""
    if identity.email:
        local = identity.email.split("@", 1)[0].strip()
        parts = [
            p
            for p in local.replace(".", " ").replace("_", " ").replace("-", " ").split()
            if p
        ]
        if parts:
            return " ".join(p.capitalize() for p in parts[:3])
    if identity.phone:
        digits = "".join(ch for ch in identity.phone if ch.isdigit())
        if len(digits) >= 4:
            return f"Commuter {digits[-4:]}"
    return "Campus Commuter"


def default_commute_preference(home_area: str, campus_name: str) -> dict[str, Any]:
    """Return default daily commute preference document."""
    return {
        "default_origin": home_area,
        "origin_landmark": "Near Neugal Café",
        "origin_lat": DEFAULT_ORIGIN_LAT,
        "origin_lng": DEFAULT_ORIGIN_LNG,
        "default_destination": campus_name,
        "dest_gate": "Main Gate",
        "dest_lat": DEFAULT_DEST_LAT,
        "dest_lng": DEFAULT_DEST_LNG,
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
            or derive_fallback_name(identity)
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
            "wallet_balance_inr": "0.00",
            "pending_dues_inr": "0.00",
            "auth_provider": identity.provider,
            "avatar_tone": "green",
            "profile_picture": identity.picture,
            "shared_trips_count": 0,
            "fcm_token": None,
            "commute_preference": default_commute_preference(home_area, campus_name),
            "vehicles": [],
            "created_at": utc_now_iso(),
        }
        if is_admin_user(user_doc):
            user_doc["role"] = "admin"
        created = await store.set_doc("users", user_id, user_doc)
        return apply_effective_role(created)

    updates: dict[str, Any] = {}
    stored_uid = user.get("firebase_uid") or ""
    if not stored_uid or (
        not identity.uid.startswith("dev-") and stored_uid.startswith(("dev-", "seed-"))
    ):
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
    if identity.picture and not user.get("profile_picture"):
        updates["profile_picture"] = identity.picture
    if get_configured_admin_identifiers():
        candidate_user = {**user, **updates}
        effective_role = "admin" if is_admin_user(candidate_user) else "user"
        if user.get("role") != effective_role:
            updates["role"] = effective_role

    if updates:
        updated = await store.update_doc("users", user["id"], updates)
        return apply_effective_role(updated)
    return apply_effective_role(user)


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
    user = await get_or_create_user_from_identity(store, identity)
    return apply_effective_role(user)


async def require_admin(
    current_user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """FastAPI dependency restricting admin endpoints to authorized admin accounts."""
    if not is_admin_user(current_user):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin access is restricted to authorized accounts.",
        )
    return current_user

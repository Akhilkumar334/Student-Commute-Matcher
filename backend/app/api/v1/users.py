"""User profile, commute preferences, and vehicle endpoints."""

import uuid
from typing import Any

from fastapi import APIRouter, Depends

from app.core.store import StoreProtocol, get_store
from app.schemas.user import (
    CommutePreferenceOut,
    CommutePreferenceUpdate,
    UserOut,
    UserUpdate,
    VehicleCreate,
    VehicleOut,
)
from app.services.auth_service import compute_initials, get_current_user

router = APIRouter(prefix="/users", tags=["users"])


@router.patch("/me", response_model=UserOut)
async def update_my_profile(
    payload: UserUpdate,
    current_user: dict[str, Any] = Depends(get_current_user),
    store: StoreProtocol = Depends(get_store),
) -> dict[str, Any]:
    """Update profile fields or FCM push token for the signed-in student."""
    updates: dict[str, Any] = {}
    if payload.full_name is not None:
        updates["full_name"] = payload.full_name
        updates["initials"] = compute_initials(payload.full_name)
    if payload.campus_name is not None:
        updates["campus_name"] = payload.campus_name
    if payload.home_area is not None:
        updates["home_area"] = payload.home_area
    if payload.fcm_token is not None:
        updates["fcm_token"] = payload.fcm_token

    if not updates:
        return current_user
    return await store.update_doc("users", current_user["id"], updates)


@router.put("/me/preferences", response_model=CommutePreferenceOut)
async def update_my_preferences(
    payload: CommutePreferenceUpdate,
    current_user: dict[str, Any] = Depends(get_current_user),
    store: StoreProtocol = Depends(get_store),
) -> dict[str, Any]:
    """Create or update the student's default daily commute corridor and departure time."""
    pref_doc = payload.model_dump()
    pref_doc["default_departure_time"] = payload.default_departure_time.isoformat()
    await store.update_doc("users", current_user["id"], {"commute_preference": pref_doc})
    return pref_doc


@router.get("/me/vehicles", response_model=list[VehicleOut])
async def list_my_vehicles(
    current_user: dict[str, Any] = Depends(get_current_user),
) -> list[dict[str, Any]]:
    """List vehicles registered by the current student."""
    return list(current_user.get("vehicles", []))


@router.post("/me/vehicles", response_model=VehicleOut, status_code=201)
async def create_vehicle(
    payload: VehicleCreate,
    current_user: dict[str, Any] = Depends(get_current_user),
    store: StoreProtocol = Depends(get_store),
) -> dict[str, Any]:
    """Register a car or bike for offering commute rides."""
    vehicles = list(current_user.get("vehicles", []))
    if payload.is_default:
        for v in vehicles:
            v["is_default"] = False

    new_vehicle = {"id": str(uuid.uuid4()), **payload.model_dump()}
    vehicles.append(new_vehicle)
    await store.update_doc("users", current_user["id"], {"vehicles": vehicles})
    return new_vehicle

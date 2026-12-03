"""User profile, commute preferences, and vehicle endpoints."""

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.database import get_db
from app.models import CommutePreference, User, Vehicle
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
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> User:
    """Update profile fields or FCM push token for the signed-in student."""
    if payload.full_name is not None:
        current_user.full_name = payload.full_name
        current_user.initials = compute_initials(payload.full_name)
    if payload.campus_name is not None:
        current_user.campus_name = payload.campus_name
    if payload.home_area is not None:
        current_user.home_area = payload.home_area
    if payload.fcm_token is not None:
        current_user.fcm_token = payload.fcm_token

    await db.commit()
    stmt = (
        select(User)
        .options(selectinload(User.commute_preference), selectinload(User.vehicles))
        .where(User.id == current_user.id)
    )
    return (await db.execute(stmt)).scalar_one()


@router.put("/me/preferences", response_model=CommutePreferenceOut)
async def update_my_preferences(
    payload: CommutePreferenceUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> CommutePreference:
    """Create or update the student's default daily commute corridor and departure time."""
    stmt = select(CommutePreference).where(CommutePreference.user_id == current_user.id)
    pref = (await db.execute(stmt)).scalar_one_or_none()
    if pref is None:
        pref = CommutePreference(user_id=current_user.id, **payload.model_dump())
        db.add(pref)
    else:
        for field, value in payload.model_dump().items():
            setattr(pref, field, value)

    await db.commit()
    await db.refresh(pref)
    return pref


@router.get("/me/vehicles", response_model=list[VehicleOut])
async def list_my_vehicles(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[Vehicle]:
    """List vehicles registered by the current student."""
    stmt = select(Vehicle).where(Vehicle.owner_id == current_user.id)
    return list((await db.execute(stmt)).scalars().all())


@router.post("/me/vehicles", response_model=VehicleOut, status_code=201)
async def create_vehicle(
    payload: VehicleCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Vehicle:
    """Register a car or bike for offering commute rides."""
    if payload.is_default:
        existing = (
            await db.execute(select(Vehicle).where(Vehicle.owner_id == current_user.id))
        ).scalars().all()
        for v in existing:
            v.is_default = False

    vehicle = Vehicle(owner_id=current_user.id, **payload.model_dump())
    db.add(vehicle)
    await db.commit()
    await db.refresh(vehicle)
    return vehicle

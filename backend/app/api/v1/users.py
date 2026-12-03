"""User profile, verification uploads, commute preferences, and vehicle endpoints."""

import uuid

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.database import get_db
from app.models import CommutePreference, RideFeedback, User, Vehicle
from app.schemas.feedback import DriverProfileOut, FeedbackOut
from app.schemas.user import (
    CommutePreferenceOut,
    CommutePreferenceUpdate,
    UserOut,
    UserUpdate,
    VehicleCreate,
    VehicleOut,
)
from app.services.auth_service import compute_initials, get_current_user
from app.services.upload_service import save_verification_upload

router = APIRouter(prefix="/users", tags=["users"])


async def _reload_user(db: AsyncSession, user_id: uuid.UUID) -> User:
    stmt = (
        select(User)
        .options(selectinload(User.commute_preference), selectinload(User.vehicles))
        .where(User.id == user_id)
    )
    return (await db.execute(stmt)).scalar_one()


@router.patch("/me", response_model=UserOut)
async def update_my_profile(
    payload: UserUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> User:
    """Update full profile fields or FCM push token for the signed-in student."""
    if payload.full_name is not None:
        current_user.full_name = payload.full_name
        current_user.initials = compute_initials(payload.full_name)
    if payload.email is not None:
        cleaned_email = payload.email.strip() or None
        if cleaned_email != current_user.email and cleaned_email is not None:
            existing = (
                await db.execute(select(User).where(User.email == cleaned_email, User.id != current_user.id))
            ).scalar_one_or_none()
            if existing is not None:
                raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email already in use")
        current_user.email = cleaned_email
    if payload.phone is not None:
        cleaned_phone = payload.phone.strip() or None
        if cleaned_phone != current_user.phone and cleaned_phone is not None:
            existing = (
                await db.execute(select(User).where(User.phone == cleaned_phone, User.id != current_user.id))
            ).scalar_one_or_none()
            if existing is not None:
                raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Phone number already in use")
        current_user.phone = cleaned_phone
    if payload.campus_name is not None:
        current_user.campus_name = payload.campus_name
    if payload.home_area is not None:
        current_user.home_area = payload.home_area
    if payload.department is not None:
        current_user.department = payload.department.strip() or None
    if payload.academic_year is not None:
        current_user.academic_year = payload.academic_year.strip() or None
    if payload.bio is not None:
        current_user.bio = payload.bio.strip() or None
    if payload.profession is not None:
        current_user.profession = payload.profession
    if payload.fcm_token is not None:
        current_user.fcm_token = payload.fcm_token

    await db.commit()
    return await _reload_user(db, current_user.id)


@router.post("/me/student-verification", response_model=UserOut)
async def submit_student_verification(
    student_id_number: str = Form(..., min_length=2, max_length=64),
    id_card_image: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> User:
    """Upload college ID card image locally and mark student verification as pending."""
    saved_path = await save_verification_upload(
        id_card_image,
        subdir="student_ids",
        user_id=current_user.id,
        prefix="student_id",
    )
    current_user.student_id_number = student_id_number.strip()
    current_user.student_id_image_path = saved_path
    current_user.student_verification_status = "pending"
    current_user.student_rejection_reason = None
    await db.commit()
    return await _reload_user(db, current_user.id)


@router.post("/me/driver-verification", response_model=UserOut)
async def submit_driver_verification(
    driving_license_number: str = Form(..., min_length=4, max_length=64),
    vehicle_type: str = Form("car"),
    vehicle_label: str = Form(..., min_length=2, max_length=120),
    registration_number: str = Form(..., min_length=3, max_length=40),
    total_passenger_capacity: int = Form(3),
    has_ac: bool = Form(True),
    profession: str | None = Form(None),
    license_image: UploadFile = File(...),
    rc_image: UploadFile | None = File(None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> User:
    """Upload driving licence & vehicle RC locally, register vehicle, and set driver verification pending."""
    if vehicle_type not in {"car", "bike"}:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="vehicle_type must be 'car' or 'bike'")
    if profession is not None:
        if profession not in {"student", "faculty", "local_driver", "driver"}:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid profession")
        current_user.profession = profession

    license_path = await save_verification_upload(
        license_image,
        subdir="driver_docs",
        user_id=current_user.id,
        prefix="license",
    )
    rc_path: str | None = current_user.vehicle_rc_image_path
    if rc_image is not None and rc_image.filename:
        rc_path = await save_verification_upload(
            rc_image,
            subdir="driver_docs",
            user_id=current_user.id,
            prefix="rc",
        )

    existing_vehicles = (
        await db.execute(select(Vehicle).where(Vehicle.owner_id == current_user.id))
    ).scalars().all()
    for v in existing_vehicles:
        v.is_default = False

    cap = 1 if vehicle_type == "bike" else max(1, min(6, total_passenger_capacity))
    vehicle = Vehicle(
        owner_id=current_user.id,
        vehicle_type=vehicle_type,
        label=vehicle_label.strip(),
        registration_number=registration_number.strip().upper(),
        total_passenger_capacity=cap,
        has_ac=has_ac if vehicle_type == "car" else False,
        is_default=True,
    )
    db.add(vehicle)

    current_user.driving_license_number = driving_license_number.strip().upper()
    current_user.driver_license_image_path = license_path
    current_user.vehicle_rc_image_path = rc_path
    current_user.driver_verification_status = "pending"
    current_user.driver_rejection_reason = None

    await db.commit()
    return await _reload_user(db, current_user.id)


@router.get("/{user_id}/driver-profile", response_model=DriverProfileOut)
async def get_driver_profile(
    user_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
) -> DriverProfileOut:
    """Return a driver's public verification status, ratings, and passenger feedback."""
    driver = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    if driver is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Driver not found")

    fb_rows = (
        await db.execute(
            select(RideFeedback, User)
            .join(User, User.id == RideFeedback.passenger_id)
            .where(RideFeedback.driver_id == driver.id)
            .order_by(RideFeedback.created_at.desc())
        )
    ).all()

    feedbacks = [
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
        for fb, passenger in fb_rows
    ]

    return DriverProfileOut(
        id=driver.id,
        full_name=driver.full_name,
        initials=driver.initials,
        campus_name=driver.campus_name,
        department=driver.department,
        academic_year=driver.academic_year,
        student_verification_status=driver.student_verification_status,
        driver_verification_status=driver.driver_verification_status,
        is_suspended=driver.is_suspended,
        is_banned=driver.is_banned,
        rating_avg=driver.rating_avg,
        rating_count=driver.rating_count,
        negative_report_count=driver.negative_report_count,
        shared_trips_count=driver.shared_trips_count,
        feedbacks=feedbacks,
    )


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

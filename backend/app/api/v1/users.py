"""User profile, verification uploads, commute preferences, and vehicle endpoints."""

from __future__ import annotations

import uuid
from typing import Any

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Request,
    Response,
    UploadFile,
    status,
)

from app.api.v1.feedback import list_driver_feedback_items
from app.core.cache import apply_http_cache
from app.core.store import StoreProtocol, get_store
from app.schemas.feedback import DriverProfileOut
from app.schemas.user import (
    CommutePreferenceOut,
    CommutePreferenceUpdate,
    UserOut,
    UserUpdate,
    VehicleCreate,
    VehicleOut,
)
from app.services.auth_service import apply_effective_role, compute_initials, get_current_user
from app.services.upload_service import (
    read_stored_verification_document,
    save_verification_upload,
)

router = APIRouter(prefix="/users", tags=["users"])


@router.patch("/me", response_model=UserOut)
async def update_my_profile(
    payload: UserUpdate,
    current_user: dict[str, Any] = Depends(get_current_user),
    store: StoreProtocol = Depends(get_store),
) -> dict[str, Any]:
    """Update full profile fields or FCM push token for the signed-in student."""
    updates: dict[str, Any] = {}
    if payload.full_name is not None:
        updates["full_name"] = payload.full_name
        updates["initials"] = compute_initials(payload.full_name)
    if payload.email is not None:
        cleaned_email = payload.email.strip() or None
        if cleaned_email != current_user.get("email") and cleaned_email is not None:
            existing = await store.query_eq("users", "email", cleaned_email)
            if any(u["id"] != current_user["id"] for u in existing):
                raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email already in use")
        updates["email"] = cleaned_email
    if payload.phone is not None:
        cleaned_phone = payload.phone.strip() or None
        if cleaned_phone != current_user.get("phone") and cleaned_phone is not None:
            existing = await store.query_eq("users", "phone", cleaned_phone)
            if any(u["id"] != current_user["id"] for u in existing):
                raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Phone number already in use")
        updates["phone"] = cleaned_phone
    if payload.campus_name is not None:
        updates["campus_name"] = payload.campus_name
    if payload.home_area is not None:
        updates["home_area"] = payload.home_area
    if payload.department is not None:
        updates["department"] = payload.department.strip() or None
    if payload.academic_year is not None:
        updates["academic_year"] = payload.academic_year.strip() or None
    if payload.bio is not None:
        updates["bio"] = payload.bio.strip() or None
    if payload.fcm_token is not None:
        updates["fcm_token"] = payload.fcm_token

    if not updates:
        return apply_effective_role(current_user)
    updated = await store.update_doc("users", current_user["id"], updates)
    return apply_effective_role(updated)


@router.post("/me/student-verification", response_model=UserOut)
async def submit_student_verification(
    student_id_number: str = Form(..., min_length=2, max_length=64),
    id_card_image: UploadFile | None = File(None),
    current_user: dict[str, Any] = Depends(get_current_user),
    store: StoreProtocol = Depends(get_store),
) -> dict[str, Any]:
    """Upload college ID card image and mark student verification as pending."""
    saved_path = current_user.get("student_id_image_path")
    if id_card_image is not None and id_card_image.filename:
        saved_path = await save_verification_upload(
            id_card_image,
            subdir="student_ids",
            user_id=current_user["id"],
            prefix="student_id",
            store=store,
        )
    if not saved_path:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please upload an image of your college ID card.",
        )
    updated = await store.update_doc(
        "users",
        current_user["id"],
        {
            "student_id_number": student_id_number.strip(),
            "student_id_image_path": saved_path,
            "student_verification_status": "pending",
            "student_rejection_reason": None,
        },
    )
    return apply_effective_role(updated)


@router.post("/me/driver-verification", response_model=UserOut)
async def submit_driver_verification(
    driving_license_number: str = Form(..., min_length=4, max_length=64),
    vehicle_type: str = Form("car"),
    vehicle_label: str = Form(..., min_length=2, max_length=120),
    registration_number: str = Form(..., min_length=3, max_length=40),
    total_passenger_capacity: int = Form(3),
    has_ac: bool = Form(True),
    license_image: UploadFile | None = File(None),
    rc_image: UploadFile | None = File(None),
    current_user: dict[str, Any] = Depends(get_current_user),
    store: StoreProtocol = Depends(get_store),
) -> dict[str, Any]:
    """Upload driving licence & vehicle RC, upsert vehicle, and set driver verification pending."""
    if vehicle_type not in {"car", "bike"}:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="vehicle_type must be 'car' or 'bike'")

    license_path = current_user.get("driver_license_image_path")
    if license_image is not None and license_image.filename:
        license_path = await save_verification_upload(
            license_image,
            subdir="driver_docs",
            user_id=current_user["id"],
            prefix="license",
            store=store,
        )
    if not license_path:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please upload your driving licence document.",
        )
    rc_path: str | None = current_user.get("vehicle_rc_image_path")
    if rc_image is not None and rc_image.filename:
        rc_path = await save_verification_upload(
            rc_image,
            subdir="driver_docs",
            user_id=current_user["id"],
            prefix="rc",
            store=store,
        )

    reg_norm = registration_number.strip().upper()
    vehicles = list(current_user.get("vehicles", []))
    for v in vehicles:
        v["is_default"] = False

    cap = 1 if vehicle_type == "bike" else max(1, min(6, total_passenger_capacity))
    existing_idx = next(
        (i for i, v in enumerate(vehicles) if str(v.get("registration_number", "")).upper() == reg_norm),
        None,
    )
    vehicle_entry = {
        "id": vehicles[existing_idx]["id"] if existing_idx is not None else str(uuid.uuid4()),
        "vehicle_type": vehicle_type,
        "label": vehicle_label.strip(),
        "registration_number": reg_norm,
        "total_passenger_capacity": cap,
        "has_ac": has_ac if vehicle_type == "car" else False,
        "is_default": True,
    }
    if existing_idx is not None:
        vehicles[existing_idx] = vehicle_entry
    else:
        vehicles.append(vehicle_entry)

    updated = await store.update_doc(
        "users",
        current_user["id"],
        {
            "vehicles": vehicles,
            "driving_license_number": driving_license_number.strip().upper(),
            "driver_license_image_path": license_path,
            "vehicle_rc_image_path": rc_path,
            "driver_verification_status": "pending",
            "driver_rejection_reason": None,
        },
    )
    return apply_effective_role(updated)


@router.get("/documents/{doc_id}")
async def get_verification_document(
    doc_id: str,
    store: StoreProtocol = Depends(get_store),
) -> Response:
    """Serve a verification document persisted in Firestore/store."""
    raw, content_type, filename = await read_stored_verification_document(store, doc_id)
    return Response(
        content=raw,
        media_type=content_type,
        headers={
            "Cache-Control": "public, max-age=31536000, immutable",
            "Content-Disposition": f'inline; filename="{filename}"',
        },
    )


@router.get("/{user_id}/driver-profile", response_model=DriverProfileOut)
async def get_driver_profile(
    user_id: str,
    request: Request,
    response: Response,
    _current_user: dict[str, Any] = Depends(get_current_user),
    store: StoreProtocol = Depends(get_store),
) -> Any:
    """Return a driver's full verification status, contact info, vehicles, ratings, and feedback."""
    driver = await store.get_doc("users", user_id)
    if driver is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Driver not found")

    feedbacks = await list_driver_feedback_items(store, user_id)
    all_driver_trips = await store.query_eq("trips", "driver_id", user_id)
    completed_rides_count = max(
        sum(1 for t in all_driver_trips if t.get("status") == "completed"),
        int(driver.get("shared_trips_count", 0)),
    )

    profile = DriverProfileOut(
        id=driver["id"],
        full_name=driver["full_name"],
        initials=driver["initials"],
        email=driver.get("email"),
        phone=driver.get("phone"),
        bio=driver.get("bio"),
        profession=driver.get("profession", "student"),
        campus_name=driver["campus_name"],
        department=driver.get("department"),
        academic_year=driver.get("academic_year"),
        student_verification_status=driver.get("student_verification_status", "unverified"),
        driver_verification_status=driver.get("driver_verification_status", "unverified"),
        is_suspended=bool(driver.get("is_suspended", False)),
        is_banned=bool(driver.get("is_banned", False)),
        rating_avg=float(driver.get("rating_avg", 0.0)),
        rating_count=int(driver.get("rating_count", 0)),
        negative_report_count=int(driver.get("negative_report_count", 0)),
        shared_trips_count=int(driver.get("shared_trips_count", 0)),
        completed_rides_count=completed_rides_count,
        vehicles=[VehicleOut(**v) for v in driver.get("vehicles", [])],
        feedbacks=feedbacks,
    )
    return apply_http_cache(
        request,
        response,
        profile,
        cache_control="private, max-age=120, stale-while-revalidate=300",
    )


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

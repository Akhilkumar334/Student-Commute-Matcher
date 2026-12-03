"""Tests for profile updates, local document uploads, admin verification, feedback, and suspension."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from httpx import AsyncClient

from app.core.config import UPLOAD_ROOT
from app.core.store import MemoryStore, utc_now_iso

ADMIN_HEADERS = {"Authorization": "Bearer dev:google:aditya.sharma@rbu.ac.in"}
NEW_DRIVER_HEADERS = {"Authorization": "Bearer dev:google:kiran.verma@rbu.ac.in"}


@pytest.mark.asyncio
async def test_profile_and_local_verification_uploads_and_admin_approval(
    client: AsyncClient,
) -> None:
    # 1. Sync new user and update full profile
    session_resp = await client.post("/api/v1/auth/session", headers=NEW_DRIVER_HEADERS, json={})
    assert session_resp.status_code == 200
    user_id = session_resp.json()["id"]

    patch_resp = await client.patch(
        "/api/v1/users/me",
        headers=NEW_DRIVER_HEADERS,
        json={
            "full_name": "Kiran Verma",
            "phone": "+919816011223",
            "department": "B.Tech CSE",
            "academic_year": "4th Year",
            "bio": "Morning commuter from Palampur",
        },
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["department"] == "B.Tech CSE"
    assert patch_resp.json()["phone"] == "+919816011223"

    # 2. Unverified user cannot offer a ride
    departure = (datetime.now(UTC) + timedelta(hours=4)).isoformat()
    blocked_resp = await client.post(
        "/api/v1/trips",
        headers=NEW_DRIVER_HEADERS,
        json={
            "origin_name": "Palampur",
            "origin_landmark": "Bus Stand",
            "destination_name": "RBU Campus",
            "destination_gate": "Main Gate",
            "departure_at": departure,
            "vehicle_type": "car",
            "total_seats": 2,
            "max_detour_km": 2.0,
            "pickup_flexibility_min": 10,
            "has_ac": True,
        },
    )
    assert blocked_resp.status_code == 403

    # 3. Upload student ID image locally
    stu_resp = await client.post(
        "/api/v1/users/me/student-verification",
        headers=NEW_DRIVER_HEADERS,
        data={"student_id_number": "RBU2022CS099"},
        files={"id_card_image": ("college_id.png", b"\x89PNG\r\n\x1a\nfake-id", "image/png")},
    )
    assert stu_resp.status_code == 200
    stu_data = stu_resp.json()
    assert stu_data["student_verification_status"] == "pending"
    assert stu_data["student_id_image_path"].startswith("/uploads/student_ids/")
    stu_disk_path = UPLOAD_ROOT / stu_data["student_id_image_path"].removeprefix("/uploads/")
    assert stu_disk_path.is_file()

    # 4. Upload driver licence + vehicle RC locally
    drv_resp = await client.post(
        "/api/v1/users/me/driver-verification",
        headers=NEW_DRIVER_HEADERS,
        data={
            "driving_license_number": "HP37-20210088123",
            "vehicle_type": "car",
            "vehicle_label": "Hyundai i20",
            "registration_number": "HP 37 C 9012",
            "total_passenger_capacity": "3",
            "has_ac": "true",
        },
        files={
            "license_image": ("license.jpg", b"\xff\xd8\xff\xe0fake-lic", "image/jpeg"),
            "rc_image": ("rc.png", b"\x89PNG\r\n\x1a\nfake-rc", "image/png"),
        },
    )
    assert drv_resp.status_code == 200
    drv_data = drv_resp.json()
    assert drv_data["driver_verification_status"] == "pending"
    assert drv_data["driver_license_image_path"].startswith("/uploads/driver_docs/")
    assert drv_data["vehicle_rc_image_path"].startswith("/uploads/driver_docs/")
    assert (UPLOAD_ROOT / drv_data["driver_license_image_path"].removeprefix("/uploads/")).is_file()

    # 5. Admin verifies driver first — student still blocked until Student ID is verified!
    verify_drv = await client.post(
        f"/api/v1/admin/users/{user_id}/verify-driver",
        headers=ADMIN_HEADERS,
        json={"decision": "verified"},
    )
    assert verify_drv.status_code == 200
    assert verify_drv.json()["driver_verification_status"] == "verified"

    still_blocked = await client.post(
        "/api/v1/trips",
        headers=NEW_DRIVER_HEADERS,
        json={
            "origin_name": "Palampur",
            "origin_landmark": "Bus Stand",
            "destination_name": "RBU Campus",
            "destination_gate": "Main Gate",
            "departure_at": departure,
            "vehicle_type": "car",
            "total_seats": 2,
            "max_detour_km": 2.0,
            "pickup_flexibility_min": 10,
            "has_ac": True,
        },
    )
    assert still_blocked.status_code == 403

    # Admin verifies student ID as well -> now allowed!
    verify_stu = await client.post(
        f"/api/v1/admin/users/{user_id}/verify-student",
        headers=ADMIN_HEADERS,
        json={"decision": "verified"},
    )
    assert verify_stu.status_code == 200
    assert verify_stu.json()["student_verification_status"] == "verified"

    # 6. Verified driver can now publish a ride
    allowed_resp = await client.post(
        "/api/v1/trips",
        headers=NEW_DRIVER_HEADERS,
        json={
            "origin_name": "Palampur",
            "origin_landmark": "Bus Stand",
            "destination_name": "RBU Campus",
            "destination_gate": "Main Gate",
            "departure_at": departure,
            "vehicle_type": "car",
            "total_seats": 2,
            "max_detour_km": 2.0,
            "pickup_flexibility_min": 10,
            "has_ac": True,
        },
    )
    assert allowed_resp.status_code == 201

    # Clean up uploaded test files
    for rel in [
        stu_data["student_id_image_path"],
        drv_data["driver_license_image_path"],
        drv_data["vehicle_rc_image_path"],
    ]:
        if rel:
            p = UPLOAD_ROOT / rel.removeprefix("/uploads/")
            if p.exists():
                p.unlink()


@pytest.mark.asyncio
async def test_feedback_ten_negative_reports_and_admin_suspension(
    client: AsyncClient,
    memory_store: MemoryStore,
) -> None:
    aman_list = await memory_store.query_eq("users", "email", "aman.sharma@rbu.ac.in")
    assert len(aman_list) == 1
    aman = aman_list[0]
    aman_id = aman["id"]

    # Create 10 completed trips by Aman and submit 10 negative reports from 10 passengers
    for idx in range(10):
        trip_id = str(uuid.uuid4())
        await memory_store.set_doc(
            "trips",
            trip_id,
            {
                "id": trip_id,
                "driver_id": aman_id,
                "origin_name": "Palampur",
                "origin_landmark": "Neugal Cafe",
                "origin_lat": 32.1109,
                "origin_lng": 76.5363,
                "destination_name": "RBU Campus",
                "destination_gate": "Main Gate",
                "dest_lat": 32.1248,
                "dest_lng": 76.5588,
                "route_waypoints": [],
                "departure_at": (datetime.now(UTC) - timedelta(days=idx + 1)).isoformat(),
                "total_seats": 3,
                "available_seats": 2,
                "max_detour_km": 2.0,
                "pickup_flexibility_min": 10,
                "has_ac": True,
                "vehicle_type": "car",
                "estimated_distance_km": 6.0,
                "estimated_saving_inr": "42.00",
                "estimated_co2_kg": 1.2,
                "status": "completed",
                "created_at": utc_now_iso(),
            },
        )

        passenger_headers = {"Authorization": f"Bearer dev:google:reporter{idx}@rbu.ac.in"}
        await client.post("/api/v1/auth/session", headers=passenger_headers, json={})

        fb_resp = await client.post(
            "/api/v1/feedback",
            headers=passenger_headers,
            json={
                "trip_id": trip_id,
                "rating": 1,
                "comment": f"Unsafe driving incident #{idx + 1}",
                "is_negative_report": True,
                "report_reason": "Rash driving",
            },
        )
        assert fb_resp.status_code == 201

    # Admin filters flagged drivers (>= 10 negative reports)
    flagged_resp = await client.get(
        "/api/v1/admin/users?filter_by=flagged",
        headers=ADMIN_HEADERS,
    )
    assert flagged_resp.status_code == 200
    flagged_ids = [u["id"] for u in flagged_resp.json()]
    assert aman_id in flagged_ids

    # Admin reviews feedback history and suspends Aman
    hist_resp = await client.get(
        f"/api/v1/admin/users/{aman_id}/feedback",
        headers=ADMIN_HEADERS,
    )
    assert hist_resp.status_code == 200
    assert len(hist_resp.json()) >= 10

    mod_resp = await client.post(
        f"/api/v1/admin/users/{aman_id}/moderation",
        headers=ADMIN_HEADERS,
        json={"action": "suspend", "reason": "Exceeded 10 negative feedback reports"},
    )
    assert mod_resp.status_code == 200
    assert mod_resp.json()["is_suspended"] is True

    # Suspended driver cannot offer a new ride
    aman_headers = {"Authorization": "Bearer dev:google:aman.sharma@rbu.ac.in"}
    blocked_trip = await client.post(
        "/api/v1/trips",
        headers=aman_headers,
        json={
            "origin_name": "Palampur",
            "origin_landmark": "Bus Stand",
            "destination_name": "RBU Campus",
            "destination_gate": "Main Gate",
            "departure_at": (datetime.now(UTC) + timedelta(hours=5)).isoformat(),
            "vehicle_type": "car",
            "total_seats": 2,
            "max_detour_km": 2.0,
            "pickup_flexibility_min": 10,
            "has_ac": True,
        },
    )
    assert blocked_trip.status_code == 403


@pytest.mark.asyncio
async def test_admin_endpoints_restricted_to_selected_env_ids(
    client: AsyncClient,
) -> None:
    from app.core.config import get_settings

    # Regular user cannot access admin endpoints
    regular_headers = {"Authorization": "Bearer dev:google:regular.student@rbu.ac.in"}
    regular_session = await client.post("/api/v1/auth/session", headers=regular_headers, json={})
    assert regular_session.status_code == 200
    assert regular_session.json()["role"] == "user"

    denied = await client.get("/api/v1/admin/users", headers=regular_headers)
    assert denied.status_code == 403

    # When ADMIN_EMAILS / ADMIN_IDS is configured, only the selected Google ID gets admin access
    settings = get_settings()
    settings.ADMIN_EMAILS = ["selected.admin@gmail.com"]

    selected_headers = {"Authorization": "Bearer dev:google:selected.admin@gmail.com"}
    selected_session = await client.post("/api/v1/auth/session", headers=selected_headers, json={})
    assert selected_session.status_code == 200
    assert selected_session.json()["role"] == "admin"

    allowed = await client.get("/api/v1/admin/users", headers=selected_headers)
    assert allowed.status_code == 200

    # Other users (even seeded demo admin) are denied when allowlist excludes them
    non_listed_me = await client.get("/api/v1/auth/me", headers=ADMIN_HEADERS)
    assert non_listed_me.status_code == 200
    assert non_listed_me.json()["role"] == "user"

    non_listed_admin = await client.get("/api/v1/admin/users", headers=ADMIN_HEADERS)
    assert non_listed_admin.status_code == 403

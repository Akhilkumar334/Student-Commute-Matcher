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


@pytest.mark.asyncio
async def test_ride_pricing_and_authenticated_driver_profile(client: AsyncClient) -> None:
    # Unauthenticated access to sensitive driver profile is blocked
    drv_session = await client.post("/api/v1/auth/session", headers=NEW_DRIVER_HEADERS, json={})
    assert drv_session.status_code == 200
    driver_id = drv_session.json()["id"]

    unauth_profile = await client.get(f"/api/v1/users/{driver_id}/driver-profile")
    assert unauth_profile.status_code == 401

    # Verify driver and set contact/vehicle info
    await client.patch(
        "/api/v1/users/me",
        headers=NEW_DRIVER_HEADERS,
        json={"full_name": "Kiran Verma", "phone": "+919816055443"},
    )
    await client.post(
        "/api/v1/users/me/student-verification",
        headers=NEW_DRIVER_HEADERS,
        data={"student_id_number": "RBU2022CS099"},
        files={"id_card_image": ("college_id.png", b"\x89PNG\r\n\x1a\nfake-id", "image/png")},
    )
    await client.post(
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
        files={"license_image": ("license.jpg", b"\xff\xd8\xff\xe0fake-lic", "image/jpeg")},
    )
    await client.post(
        f"/api/v1/admin/users/{driver_id}/verify-student",
        headers=ADMIN_HEADERS,
        json={"decision": "verified"},
    )
    await client.post(
        f"/api/v1/admin/users/{driver_id}/verify-driver",
        headers=ADMIN_HEADERS,
        json={"decision": "verified"},
    )

    # Publish ride with custom fare ₹85
    departure = (datetime.now(UTC) + timedelta(hours=3)).isoformat()
    trip_resp = await client.post(
        "/api/v1/trips",
        headers=NEW_DRIVER_HEADERS,
        json={
            "origin_name": "Palampur",
            "origin_landmark": "Bus Stand",
            "destination_name": "RBU Campus",
            "destination_gate": "Main Gate",
            "departure_at": departure,
            "vehicle_type": "car",
            "total_seats": 3,
            "max_detour_km": 2.0,
            "pickup_flexibility_min": 10,
            "has_ac": True,
            "fare_inr": 85,
        },
    )
    assert trip_resp.status_code == 201
    trip_data = trip_resp.json()
    assert float(trip_data["fare_inr"]) == 85.0

    # Passenger searches matches and sees fare_inr = 85
    search_resp = await client.get(
        "/api/v1/matches/search",
        params={"origin": "Palampur", "destination": "RBU Campus", "departure_at": departure},
        headers=ADMIN_HEADERS,
    )
    assert search_resp.status_code == 200
    found = [m for m in search_resp.json() if m["trip_id"] == trip_data["id"]]
    assert len(found) == 1
    assert float(found[0]["fare_inr"]) == 85.0

    # Authenticated passenger inspects driver's full profile before booking
    auth_profile = await client.get(
        f"/api/v1/users/{driver_id}/driver-profile",
        headers=ADMIN_HEADERS,
    )
    assert auth_profile.status_code == 200
    prof = auth_profile.json()
    assert prof["phone"] == "+919816055443"
    assert prof["driver_verification_status"] == "verified"
    assert len(prof["vehicles"]) == 1
    assert prof["vehicles"][0]["registration_number"] == "HP 37 C 9012"

    # Passenger books 2 seats -> total_fare_inr = 170.00
    book_resp = await client.post(
        "/api/v1/ride-requests",
        headers=ADMIN_HEADERS,
        json={
            "trip_id": trip_data["id"],
            "pickup_name": "Palampur",
            "dropoff_name": "RBU Campus",
            "seats_requested": 2,
        },
    )
    assert book_resp.status_code == 201
    assert float(book_resp.json()["fare_inr"]) == 85.0
    assert float(book_resp.json()["total_fare_inr"]) == 170.0


@pytest.mark.asyncio
async def test_admin_dashboard_crud_overview_bookings_and_feedback(
    client: AsyncClient,
) -> None:
    regular_headers = {"Authorization": "Bearer dev:google:regular.rider@rbu.ac.in"}
    await client.post("/api/v1/auth/session", headers=regular_headers, json={})

    # Non-admin users are blocked from all new admin endpoints
    for endpoint in (
        "/api/v1/admin/overview",
        "/api/v1/admin/trips",
        "/api/v1/admin/bookings",
        "/api/v1/admin/feedback",
    ):
        resp = await client.get(endpoint, headers=regular_headers)
        assert resp.status_code == 403

    # Verify driver and publish a ride
    drv_session = await client.post("/api/v1/auth/session", headers=NEW_DRIVER_HEADERS, json={})
    driver_id = drv_session.json()["id"]
    await client.post(
        "/api/v1/users/me/student-verification",
        headers=NEW_DRIVER_HEADERS,
        data={"student_id_number": "RBU2022CS111"},
        files={"id_card_image": ("id.png", b"\x89PNG\r\n\x1a\nfake", "image/png")},
    )
    await client.post(
        "/api/v1/users/me/driver-verification",
        headers=NEW_DRIVER_HEADERS,
        data={
            "driving_license_number": "HP37-20210099111",
            "vehicle_type": "car",
            "vehicle_label": "Maruti Swift",
            "registration_number": "HP 37 D 1111",
            "total_passenger_capacity": "3",
            "has_ac": "true",
        },
        files={"license_image": ("lic.jpg", b"\xff\xd8\xff\xe0fake", "image/jpeg")},
    )
    await client.post(
        f"/api/v1/admin/users/{driver_id}/verify-student",
        headers=ADMIN_HEADERS,
        json={"decision": "verified"},
    )
    await client.post(
        f"/api/v1/admin/users/{driver_id}/verify-driver",
        headers=ADMIN_HEADERS,
        json={"decision": "verified"},
    )

    departure = (datetime.now(UTC) + timedelta(hours=4)).isoformat()
    trip_resp = await client.post(
        "/api/v1/trips",
        headers=NEW_DRIVER_HEADERS,
        json={
            "origin_name": "Baijnath",
            "origin_landmark": "Bus Stand",
            "destination_name": "RBU Campus",
            "destination_gate": "Main Gate",
            "departure_at": departure,
            "vehicle_type": "car",
            "total_seats": 3,
            "max_detour_km": 2.0,
            "pickup_flexibility_min": 10,
            "has_ac": True,
            "fare_inr": 60,
        },
    )
    assert trip_resp.status_code == 201
    trip_id = trip_resp.json()["id"]

    # Create a booking on that ride
    book_resp = await client.post(
        "/api/v1/ride-requests",
        headers=regular_headers,
        json={
            "trip_id": trip_id,
            "pickup_name": "Baijnath",
            "dropoff_name": "RBU Campus",
            "seats_requested": 1,
        },
    )
    assert book_resp.status_code == 201
    booking_id = book_resp.json()["id"]

    # Admin overview reflects real DB counts
    ov_resp = await client.get("/api/v1/admin/overview", headers=ADMIN_HEADERS)
    assert ov_resp.status_code == 200
    ov = ov_resp.json()
    assert ov["total_users"] >= 2
    assert ov["total_trips"] >= 1
    assert ov["total_bookings"] >= 1
    assert isinstance(ov["recent_activities"], list)

    # Admin user search & sorting
    users_resp = await client.get(
        "/api/v1/admin/users",
        params={"q": "regular.rider", "sort_by": "name"},
        headers=ADMIN_HEADERS,
    )
    assert users_resp.status_code == 200
    assert any(u["email"] == "regular.rider@rbu.ac.in" for u in users_resp.json())

    # Admin lists & updates the offered ride
    trips_resp = await client.get(
        "/api/v1/admin/trips",
        params={"q": "Baijnath"},
        headers=ADMIN_HEADERS,
    )
    assert trips_resp.status_code == 200
    assert any(t["id"] == trip_id for t in trips_resp.json())

    patch_trip = await client.patch(
        f"/api/v1/admin/trips/{trip_id}",
        headers=ADMIN_HEADERS,
        json={"fare_inr": 75, "total_seats": 4, "status": "upcoming"},
    )
    assert patch_trip.status_code == 200
    assert float(patch_trip.json()["fare_inr"]) == 75.0
    assert patch_trip.json()["total_seats"] == 4

    # Admin lists & updates booking status
    bookings_resp = await client.get("/api/v1/admin/bookings", headers=ADMIN_HEADERS)
    assert bookings_resp.status_code == 200
    assert any(b["id"] == booking_id for b in bookings_resp.json())

    patch_booking = await client.patch(
        f"/api/v1/admin/bookings/{booking_id}",
        headers=ADMIN_HEADERS,
        json={"status": "cancelled"},
    )
    assert patch_booking.status_code == 200
    assert patch_booking.json()["status"] == "cancelled"

    # Admin feedback monitoring returns list
    fb_resp = await client.get("/api/v1/admin/feedback", headers=ADMIN_HEADERS)
    assert fb_resp.status_code == 200
    assert isinstance(fb_resp.json(), list)

    # Admin deletes the ride
    del_resp = await client.delete(f"/api/v1/admin/trips/{trip_id}", headers=ADMIN_HEADERS)
    assert del_resp.status_code == 204
    after_del = await client.get("/api/v1/admin/trips", headers=ADMIN_HEADERS)
    assert all(t["id"] != trip_id for t in after_del.json())


@pytest.mark.asyncio
async def test_vercel_firestore_document_fallback_and_admin_notification(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.core.config import get_settings

    settings = get_settings()
    settings.ADMIN_EMAILS = []
    settings.ADMIN_IDS = []
    monkeypatch.setattr(settings, "VERCEL", "1")
    monkeypatch.setattr(
        "app.services.upload_service.get_storage_bucket",
        lambda: None,
    )

    student_headers = {"Authorization": "Bearer dev:google:fallback.student@rbu.ac.in"}
    session_resp = await client.post("/api/v1/auth/session", headers=student_headers, json={})
    assert session_resp.status_code == 200
    user_id = session_resp.json()["id"]

    payload_bytes = b"\x89PNG\r\n\x1a\nfallback-id-card"
    stu_resp = await client.post(
        "/api/v1/users/me/student-verification",
        headers=student_headers,
        data={"student_id_number": "RBU2024CS001"},
        files={"id_card_image": ("college_id.png", payload_bytes, "image/png")},
    )
    assert stu_resp.status_code == 200
    doc_path = stu_resp.json()["student_id_image_path"]
    assert doc_path.startswith("/api/v1/users/documents/")

    # Admin can fetch the persisted document directly via the API route
    doc_resp = await client.get(doc_path)
    assert doc_resp.status_code == 200
    assert doc_resp.content == payload_bytes
    assert doc_resp.headers["content-type"] == "image/png"

    # Admin approves student ID -> user receives a notification
    verify_resp = await client.post(
        f"/api/v1/admin/users/{user_id}/verify-student",
        headers=ADMIN_HEADERS,
        json={"decision": "verified"},
    )
    assert verify_resp.status_code == 200
    assert verify_resp.json()["student_verification_status"] == "verified"

    notif_resp = await client.get("/api/v1/rebalance/notifications", headers=student_headers)
    assert notif_resp.status_code == 200
    titles = [item["title"] for item in notif_resp.json()]
    assert "Student ID approved" in titles

"""Tests for route matching, trip publishing, seat locking, rebalancing, and impact."""

from datetime import UTC, datetime, timedelta

import pytest
from httpx import AsyncClient

ADITYA_HEADERS = {"Authorization": "Bearer dev:google:aditya.sharma@rbu.ac.in"}
DRIVER_HEADERS = {"Authorization": "Bearer dev:google:driver.new@rbu.ac.in"}
RIDER_HEADERS = {"Authorization": "Bearer dev:phone:+919112233445"}


@pytest.mark.asyncio
async def test_search_matches_returns_ranked_trips(client: AsyncClient) -> None:
    resp = await client.get(
        "/api/v1/matches/search",
        params={"origin": "Palampur", "destination": "RBU Campus", "max_detour_km": 5.0},
        headers=ADITYA_HEADERS,
    )
    assert resp.status_code == 200
    matches = resp.json()
    assert len(matches) >= 3
    scores = [m["match_score"] for m in matches]
    assert scores == sorted(scores, reverse=True)
    assert matches[0]["time_diff_minutes"] <= 30


@pytest.mark.asyncio
async def test_publish_request_accept_and_rebalance_flow(client: AsyncClient) -> None:
    departure = (datetime.now(UTC) + timedelta(hours=3)).isoformat()

    # Verify the new driver via admin before offering a ride
    drv_session = await client.post("/api/v1/auth/session", headers=DRIVER_HEADERS, json={})
    assert drv_session.status_code == 200
    driver_id = drv_session.json()["id"]
    verify_resp = await client.post(
        f"/api/v1/admin/users/{driver_id}/verify-driver",
        headers=ADITYA_HEADERS,
        json={"decision": "verified"},
    )
    assert verify_resp.status_code == 200
    verify_stu = await client.post(
        f"/api/v1/admin/users/{driver_id}/verify-student",
        headers=ADITYA_HEADERS,
        json={"decision": "verified"},
    )
    assert verify_stu.status_code == 200

    # Driver funds Security Wallet with minimum >= Rs 200
    topup_resp = await client.post(
        "/api/v1/wallet/topup",
        headers=DRIVER_HEADERS,
        json={"amount_inr": 300, "payment_method": "upi"},
    )
    assert topup_resp.status_code == 200
    assert topup_resp.json()["is_security_met"] is True

    # 1. Verified driver publishes a 1-seat trip
    trip_resp = await client.post(
        "/api/v1/trips",
        headers=DRIVER_HEADERS,
        json={
            "origin_name": "Palampur",
            "origin_landmark": "Neugal Café",
            "destination_name": "RBU Campus",
            "destination_gate": "Main Gate",
            "departure_at": departure,
            "vehicle_type": "car",
            "total_seats": 1,
            "max_detour_km": 2.0,
            "pickup_flexibility_min": 15,
            "has_ac": True,
        },
    )
    assert trip_resp.status_code == 201
    trip_id = trip_resp.json()["id"]

    # 2. Rider requests seat
    req_resp = await client.post(
        "/api/v1/ride-requests",
        headers=RIDER_HEADERS,
        json={"trip_id": trip_id, "pickup_name": "Palampur", "dropoff_name": "RBU Campus"},
    )
    assert req_resp.status_code == 201
    req_id = req_resp.json()["id"]

    # 3. Driver accepts seat request (available_seats drops to 0)
    acc_resp = await client.post(f"/api/v1/ride-requests/{req_id}/accept", headers=DRIVER_HEADERS)
    assert acc_resp.status_code == 200
    assert acc_resp.json()["status"] == "confirmed"

    # 4. Another rider cannot request a seat on the now-full trip
    full_resp = await client.post(
        "/api/v1/ride-requests",
        headers=ADITYA_HEADERS,
        json={"trip_id": trip_id, "pickup_name": "Palampur", "dropoff_name": "RBU Campus"},
    )
    assert full_resp.status_code == 409

    # 5. Driver cancels trip -> triggers rebalance event for rider
    cancel_resp = await client.post(f"/api/v1/trips/{trip_id}/cancel", headers=DRIVER_HEADERS)
    assert cancel_resp.status_code == 200
    events = cancel_resp.json()
    assert len(events) == 1
    assert events[0]["status"] == "pending"


@pytest.mark.asyncio
async def test_rebalance_accept_and_impact_endpoints(client: AsyncClient) -> None:
    events_resp = await client.get("/api/v1/rebalance/events", headers=ADITYA_HEADERS)
    assert events_resp.status_code == 200
    events = events_resp.json()
    assert len(events) >= 1
    pending = events[0]
    alt_trip_id = pending["candidates"][0]["trip_id"]

    accept_resp = await client.post(
        f"/api/v1/rebalance/events/{pending['id']}/accept",
        headers=ADITYA_HEADERS,
        json={"selected_trip_id": alt_trip_id},
    )
    assert accept_resp.status_code == 200
    assert accept_resp.json()["status"] == "reassigned"

    impact_resp = await client.get("/api/v1/impact/summary", headers=ADITYA_HEADERS)
    assert impact_resp.status_code == 200
    impact = impact_resp.json()
    assert float(impact["total_saved_inr"]) > 0
    assert len(impact["weekly_series"]) == 8

    community_resp = await client.get("/api/v1/impact/community", headers=ADITYA_HEADERS)
    assert community_resp.status_code == 200
    assert community_resp.json()["campus_name"] == "RBU Campus"

    incoming_resp = await client.get("/api/v1/ride-requests/incoming", headers=ADITYA_HEADERS)
    assert incoming_resp.status_code == 200
    incoming = incoming_resp.json()
    assert len(incoming["offered_rides"]) >= 1
    assert len(incoming["requests"]) >= 1

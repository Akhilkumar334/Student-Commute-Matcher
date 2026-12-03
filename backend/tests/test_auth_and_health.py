"""Healthcheck and authentication tests."""

import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_healthcheck(client: AsyncClient) -> None:
    resp = await client.get("/api/v1/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok", "database": "connected"}


@pytest.mark.asyncio
async def test_auth_requires_bearer_token(client: AsyncClient) -> None:
    resp = await client.get("/api/v1/auth/me")
    assert resp.status_code == 401


@pytest.mark.asyncio
async def test_auth_session_google_dev_token(client: AsyncClient) -> None:
    resp = await client.post(
        "/api/v1/auth/session",
        headers={"Authorization": "Bearer dev:google:aditya.sharma@rbu.ac.in"},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["full_name"] == "Aditya Sharma"
    assert data["campus_name"] == "RBU Campus"
    assert data["commute_preference"]["default_origin"] == "Palampur"


@pytest.mark.asyncio
async def test_auth_session_phone_provisions_new_user(client: AsyncClient) -> None:
    resp = await client.post(
        "/api/v1/auth/session",
        headers={"Authorization": "Bearer dev:phone:+919988776655"},
        json={"full_name": "Priya Verma", "home_area": "Dharamshala"},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["full_name"] == "Priya Verma"
    assert data["initials"] == "PV"
    assert data["home_area"] == "Dharamshala"

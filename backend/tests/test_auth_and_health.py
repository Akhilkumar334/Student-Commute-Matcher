"""Healthcheck and authentication tests."""

import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_healthcheck(client: AsyncClient) -> None:
    resp = await client.get("/api/v1/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok", "database": "firestore"}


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


def test_settings_strips_outer_quotes_for_pasted_vercel_values() -> None:
    from app.core.config import Settings

    settings = Settings(
        _env_file=None,
        FIREBASE_SERVICE_ACCOUNT_KEY="'{\"project_id\": \"demo\"}'",
        CORS_ORIGINS="'[\"http://localhost:8443\",\"https://*.vercel.app\"]'",
    )
    assert settings.service_account_raw == '{"project_id": "demo"}'
    assert settings.CORS_ORIGINS == ["http://localhost:8443", "https://*.vercel.app"]


def test_settings_accepts_plain_and_quoted_env_lists(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.core.config import Settings

    monkeypatch.setenv("ADMIN_EMAILS", "lostlikezoro01@gmail.com")
    monkeypatch.setenv("ADMIN_IDS", '"lostlikezoro01@gmail.com,second@rbu.ac.in"')
    monkeypatch.setenv(
        "CORS_ORIGINS",
        '\'["http://localhost:8443","https://*.vercel.app"]\'',
    )
    monkeypatch.setenv("FIREBASE_PROJECT_ID", '"commute-x-matcher"')

    settings = Settings(_env_file=None)
    assert settings.ADMIN_EMAILS == ["lostlikezoro01@gmail.com"]
    assert settings.ADMIN_IDS == ["lostlikezoro01@gmail.com", "second@rbu.ac.in"]
    assert settings.CORS_ORIGINS == ["http://localhost:8443", "https://*.vercel.app"]
    assert settings.FIREBASE_PROJECT_ID == "commute-x-matcher"


@pytest.mark.asyncio
async def test_auth_session_phone_without_name_uses_commuter_fallback(client: AsyncClient) -> None:
    resp = await client.post(
        "/api/v1/auth/session",
        headers={"Authorization": "Bearer dev:phone:+919988774321"},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["full_name"] == "Commuter 4321"
    assert data["full_name"] != "Aditya Sharma"
    assert data["phone"] == "+919988774321"

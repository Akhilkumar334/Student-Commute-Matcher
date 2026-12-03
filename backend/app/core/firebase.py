"""Firebase Admin SDK initialization, Auth token verification, and Firestore client."""

from __future__ import annotations

import asyncio
import json
from dataclasses import dataclass
from pathlib import Path

import firebase_admin
from fastapi import HTTPException, status
from firebase_admin import auth as firebase_auth
from firebase_admin import credentials, firestore

from app.core.config import get_settings


@dataclass(frozen=True)
class FirebaseIdentity:
    """Normalized identity extracted from a Firebase ID token or dev preview token."""

    uid: str
    provider: str
    email: str | None = None
    phone: str | None = None
    name: str | None = None


_firebase_initialized = False


def ensure_firebase_app() -> None:
    """Initialize the default Firebase Admin app once if credentials are available."""
    global _firebase_initialized
    if _firebase_initialized or firebase_admin._apps:
        _firebase_initialized = True
        return

    settings = get_settings()
    cred = None
    raw_cred = settings.FIREBASE_CREDENTIALS_JSON.strip()
    if raw_cred:
        if raw_cred.startswith("{"):
            cred = credentials.Certificate(json.loads(raw_cred))
        elif Path(raw_cred).expanduser().is_file():
            cred = credentials.Certificate(str(Path(raw_cred).expanduser()))

    options = {"projectId": settings.FIREBASE_PROJECT_ID} if settings.FIREBASE_PROJECT_ID else None
    if cred is not None:
        firebase_admin.initialize_app(cred, options)
    else:
        firebase_admin.initialize_app(options=options)
    _firebase_initialized = True


def get_firestore_client():
    """Return a synchronous Firestore client bound to the initialized Firebase app."""
    ensure_firebase_app()
    return firestore.client()


def _parse_dev_token(token: str) -> FirebaseIdentity | None:
    """Parse synthetic `dev:<provider>:<identifier>` tokens when AUTH_DEV_MODE is enabled."""
    if not token.startswith("dev:"):
        return None
    parts = token.split(":", 2)
    if len(parts) < 2:
        return None
    provider = parts[1].strip().lower()
    identifier = parts[2].strip() if len(parts) > 2 else ""

    if provider == "google":
        email = identifier or "aditya.sharma@rbu.ac.in"
        return FirebaseIdentity(
            uid=f"dev-google-{email}",
            provider="google",
            email=email,
            name="Aditya Sharma",
        )
    if provider == "phone":
        phone = identifier or "+919876543210"
        return FirebaseIdentity(
            uid=f"dev-phone-{phone}",
            provider="phone",
            phone=phone,
            name="Aditya Sharma",
        )
    return None


async def verify_firebase_token(token: str) -> FirebaseIdentity:
    """Verify a Firebase ID token (or dev preview token when AUTH_DEV_MODE=true)."""
    settings = get_settings()

    if settings.AUTH_DEV_MODE:
        dev_identity = _parse_dev_token(token)
        if dev_identity is not None:
            return dev_identity

    try:
        ensure_firebase_app()
        decoded = await asyncio.to_thread(firebase_auth.verify_id_token, token)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token",
        ) from exc

    sign_in_provider = (
        decoded.get("firebase", {}).get("sign_in_provider", "firebase")
        if isinstance(decoded.get("firebase"), dict)
        else "firebase"
    )
    provider = (
        "google"
        if "google" in sign_in_provider
        else "phone"
        if "phone" in sign_in_provider
        else sign_in_provider
    )

    return FirebaseIdentity(
        uid=decoded["uid"],
        provider=provider,
        email=decoded.get("email"),
        phone=decoded.get("phone_number"),
        name=decoded.get("name"),
    )

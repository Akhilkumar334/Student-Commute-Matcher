"""Firebase Admin SDK initialization, Auth token verification, and Firestore client."""

from __future__ import annotations

import asyncio
import hashlib
import json
import time
from dataclasses import dataclass
from pathlib import Path

import firebase_admin
from fastapi import HTTPException, status
from firebase_admin import auth as firebase_auth
from firebase_admin import credentials, firestore, storage

from app.core.cache import token_claims_cache
from app.core.config import get_settings


@dataclass(frozen=True)
class FirebaseIdentity:
    """Normalized identity extracted from a Firebase ID token or dev preview token."""

    uid: str
    provider: str
    email: str | None = None
    phone: str | None = None
    name: str | None = None
    picture: str | None = None


_firebase_initialized = False


def ensure_firebase_app() -> None:
    """Initialize the default Firebase Admin app once if credentials are available."""
    global _firebase_initialized
    if _firebase_initialized or firebase_admin._apps:
        _firebase_initialized = True
        return

    settings = get_settings()
    cred = None
    raw_cred = settings.service_account_raw
    if raw_cred:
        if raw_cred.startswith("{"):
            cert_dict = json.loads(raw_cred, strict=False)
            pk = cert_dict.get("private_key")
            if isinstance(pk, str) and "\\n" in pk and "\n" not in pk:
                cert_dict["private_key"] = pk.replace("\\n", "\n")
            cred = credentials.Certificate(cert_dict)
        elif Path(raw_cred).expanduser().is_file():
            cred = credentials.Certificate(str(Path(raw_cred).expanduser()))

    options: dict[str, str] = {}
    if settings.FIREBASE_PROJECT_ID:
        options["projectId"] = settings.FIREBASE_PROJECT_ID
    if settings.storage_bucket_name:
        options["storageBucket"] = settings.storage_bucket_name
    app_options = options or None
    if cred is not None:
        firebase_admin.initialize_app(cred, app_options)
    else:
        firebase_admin.initialize_app(options=app_options)
    _firebase_initialized = True


def get_firestore_client():
    """Return a synchronous Firestore client bound to the initialized Firebase app."""
    ensure_firebase_app()
    return firestore.client()


def get_storage_bucket():
    """Return a Firebase Storage bucket if configured, otherwise None."""
    settings = get_settings()
    bucket_name = settings.storage_bucket_name
    if not bucket_name:
        return None
    ensure_firebase_app()
    return storage.bucket(bucket_name)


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
            name="Aditya Sharma" if email == "aditya.sharma@rbu.ac.in" else None,
        )
    if provider == "phone":
        phone = identifier or "+919876543210"
        return FirebaseIdentity(
            uid=f"dev-phone-{phone}",
            provider="phone",
            phone=phone,
            name="Aditya Sharma" if phone == "+919876543210" else None,
        )
    return None


async def verify_firebase_token(token: str) -> FirebaseIdentity:
    """Verify a Firebase ID token (or dev preview token when AUTH_DEV_MODE=true)."""
    settings = get_settings()

    if settings.AUTH_DEV_MODE:
        dev_identity = _parse_dev_token(token)
        if dev_identity is not None:
            return dev_identity

    token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
    cached_identity = token_claims_cache.get(token_hash)
    if cached_identity is not None:
        return cached_identity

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

    identity = FirebaseIdentity(
        uid=decoded["uid"],
        provider=provider,
        email=decoded.get("email"),
        phone=decoded.get("phone_number"),
        name=decoded.get("name"),
        picture=decoded.get("picture"),
    )
    exp = decoded.get("exp")
    if isinstance(exp, (int, float)):
        ttl = max(0.0, min(300.0, float(exp) - time.time() - 5.0))
        token_claims_cache.set(token_hash, identity, ttl)
    return identity

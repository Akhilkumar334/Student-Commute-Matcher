"""Verification document storage helper supporting Firebase Storage and local filesystem."""

from __future__ import annotations

import asyncio
import mimetypes
import urllib.parse
import uuid
from pathlib import Path

from fastapi import HTTPException, UploadFile, status

from app.core.config import UPLOAD_ROOT, get_settings
from app.core.firebase import get_storage_bucket

ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".pdf"}
MAX_UPLOAD_BYTES = 5 * 1024 * 1024  # 5 MB


async def save_verification_upload(
    file: UploadFile,
    *,
    subdir: str,
    user_id: str,
    prefix: str,
) -> str:
    """Validate and persist an uploaded verification file.

    Uses Firebase Storage in production when configured, falling back to local disk
    for development and pytest runs.
    """
    filename = file.filename or "document.png"
    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file type '{ext}'. Allowed: jpg, jpeg, png, webp, pdf.",
        )

    content = await file.read()
    if not content:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty.",
        )
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="File exceeds 5 MB limit.",
        )

    safe_name = f"{user_id}_{prefix}_{uuid.uuid4().hex[:8]}{ext}"
    content_type = file.content_type or mimetypes.guess_type(safe_name)[0] or "application/octet-stream"

    settings = get_settings()
    if not settings.AUTH_DEV_MODE or settings.VERCEL:
        try:
            bucket = get_storage_bucket()
            if bucket is not None:
                blob_path = f"verifications/{subdir}/{safe_name}"
                download_token = uuid.uuid4().hex

                def _upload() -> str:
                    blob = bucket.blob(blob_path)
                    blob.cache_control = "public, max-age=31536000, immutable"
                    blob.metadata = {"firebaseStorageDownloadTokens": download_token}
                    blob.upload_from_string(content, content_type=content_type)
                    encoded = urllib.parse.quote(blob_path, safe="")
                    return (
                        f"https://firebasestorage.googleapis.com/v0/b/{bucket.name}/o/"
                        f"{encoded}?alt=media&token={download_token}"
                    )

                return await asyncio.to_thread(_upload)
        except Exception:
            if settings.VERCEL:
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Firebase Storage bucket is unavailable for document upload.",
                )

    target_dir = UPLOAD_ROOT / subdir
    target_dir.mkdir(parents=True, exist_ok=True)
    dest_path = target_dir / safe_name
    dest_path.write_bytes(content)

    return f"/uploads/{subdir}/{safe_name}"

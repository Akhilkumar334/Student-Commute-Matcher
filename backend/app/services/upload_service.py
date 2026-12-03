"""Local filesystem storage helper for verification documents and ID card images."""

from __future__ import annotations

import uuid
from pathlib import Path

from fastapi import HTTPException, UploadFile, status

from app.core.config import UPLOAD_ROOT

ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".pdf"}
MAX_UPLOAD_BYTES = 5 * 1024 * 1024  # 5 MB


async def save_verification_upload(
    file: UploadFile,
    *,
    subdir: str,
    user_id: uuid.UUID,
    prefix: str,
) -> str:
    """Validate and save an uploaded verification file locally under `uploads/<subdir>/`.

    Returns the relative URL path (e.g. `/uploads/student_ids/<filename>`).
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

    target_dir = UPLOAD_ROOT / subdir
    target_dir.mkdir(parents=True, exist_ok=True)
    safe_name = f"{user_id}_{prefix}_{uuid.uuid4().hex[:8]}{ext}"
    dest_path = target_dir / safe_name
    dest_path.write_bytes(content)

    return f"/uploads/{subdir}/{safe_name}"

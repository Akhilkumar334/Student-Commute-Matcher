"""Verification document storage helper supporting Firebase Storage, Firestore, and local disk."""

from __future__ import annotations

import asyncio
import base64
import logging
import mimetypes
import urllib.parse
import uuid
from pathlib import Path

from fastapi import HTTPException, UploadFile, status

from app.core.config import UPLOAD_ROOT, get_settings
from app.core.firebase import get_storage_bucket
from app.core.store import StoreProtocol, utc_now_iso

logger = logging.getLogger(__name__)

ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".pdf"}
MAX_UPLOAD_BYTES = 5 * 1024 * 1024  # 5 MB
FIRESTORE_B64_CHUNK_SIZE = 600_000  # Keep well below Firestore's 1 MiB document limit


async def _save_to_store(
    store: StoreProtocol,
    *,
    content: bytes,
    content_type: str,
    subdir: str,
    user_id: str,
    safe_name: str,
) -> str:
    """Persist an uploaded verification document in the active Store (Firestore / MemoryStore)."""
    doc_id = f"{uuid.uuid4().hex}{uuid.uuid4().hex[:8]}"
    b64 = base64.b64encode(content).decode("ascii")

    if len(b64) <= FIRESTORE_B64_CHUNK_SIZE:
        await store.set_doc(
            "verification_documents",
            doc_id,
            {
                "user_id": user_id,
                "subdir": subdir,
                "filename": safe_name,
                "content_type": content_type,
                "size_bytes": len(content),
                "data_b64": b64,
                "chunk_count": 0,
                "created_at": utc_now_iso(),
            },
        )
    else:
        chunks = [
            b64[i : i + FIRESTORE_B64_CHUNK_SIZE]
            for i in range(0, len(b64), FIRESTORE_B64_CHUNK_SIZE)
        ]
        operations = [
            {
                "op": "set",
                "collection": "verification_document_chunks",
                "doc_id": f"{doc_id}_{idx}",
                "data": {
                    "doc_id": doc_id,
                    "index": idx,
                    "data_b64": chunk,
                },
            }
            for idx, chunk in enumerate(chunks)
        ]
        operations.append(
            {
                "op": "set",
                "collection": "verification_documents",
                "doc_id": doc_id,
                "data": {
                    "user_id": user_id,
                    "subdir": subdir,
                    "filename": safe_name,
                    "content_type": content_type,
                    "size_bytes": len(content),
                    "data_b64": None,
                    "chunk_count": len(chunks),
                    "created_at": utc_now_iso(),
                },
            }
        )
        await store.commit_batch(operations)

    return f"/api/v1/users/documents/{doc_id}"


async def read_stored_verification_document(
    store: StoreProtocol,
    doc_id: str,
) -> tuple[bytes, str, str]:
    """Load a verification document stored in Firestore/MemoryStore."""
    doc = await store.get_doc("verification_documents", doc_id)
    if doc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Verification document not found.",
        )

    chunk_count = int(doc.get("chunk_count") or 0)
    if chunk_count > 0:
        chunk_ids = [f"{doc_id}_{idx}" for idx in range(chunk_count)]
        chunks_map = await store.get_docs_batch("verification_document_chunks", chunk_ids)
        parts: list[str] = []
        for cid in chunk_ids:
            chunk_doc = chunks_map.get(cid)
            if not chunk_doc or not chunk_doc.get("data_b64"):
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Verification document chunk is missing.",
                )
            parts.append(str(chunk_doc["data_b64"]))
        b64 = "".join(parts)
    else:
        b64 = str(doc.get("data_b64") or "")

    if not b64:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Verification document payload is empty.",
        )

    raw = base64.b64decode(b64)
    content_type = str(doc.get("content_type") or "application/octet-stream")
    filename = str(doc.get("filename") or "document")
    return raw, content_type, filename


async def save_verification_upload(
    file: UploadFile,
    *,
    subdir: str,
    user_id: str,
    prefix: str,
    store: StoreProtocol | None = None,
) -> str:
    """Validate and persist an uploaded verification file.

    Uses Firebase Storage in production when available, falling back to Firestore
    document storage in serverless/production environments or local disk in dev/tests.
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
        except Exception as exc:
            logger.warning("Firebase Storage upload unavailable, falling back: %s", exc)

        if store is not None:
            return await _save_to_store(
                store,
                content=content,
                content_type=content_type,
                subdir=subdir,
                user_id=user_id,
                safe_name=safe_name,
            )

        if settings.VERCEL:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Document storage is temporarily unavailable.",
            )

    target_dir = UPLOAD_ROOT / subdir
    target_dir.mkdir(parents=True, exist_ok=True)
    dest_path = target_dir / safe_name
    dest_path.write_bytes(content)

    return f"/uploads/{subdir}/{safe_name}"

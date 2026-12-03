"""Warm-container TTL cache and HTTP ETag / Cache-Control helpers."""

from __future__ import annotations

import hashlib
import json
import time
from collections import OrderedDict
from threading import Lock
from typing import Any

from fastapi import Request, Response
from fastapi.encoders import jsonable_encoder


class TTLCache:
    """Thread-safe bounded LRU+TTL cache for immutable or public aggregate values."""

    def __init__(self, maxsize: int = 512) -> None:
        self._maxsize = maxsize
        self._store: OrderedDict[str, tuple[float, Any]] = OrderedDict()
        self._lock = Lock()

    def get(self, key: str) -> Any | None:
        now = time.monotonic()
        with self._lock:
            entry = self._store.get(key)
            if entry is None:
                return None
            expires_at, value = entry
            if expires_at <= now:
                del self._store[key]
                return None
            self._store.move_to_end(key)
            return value

    def set(self, key: str, value: Any, ttl_seconds: float) -> None:
        if ttl_seconds <= 0:
            return
        expires_at = time.monotonic() + ttl_seconds
        with self._lock:
            self._store[key] = (expires_at, value)
            self._store.move_to_end(key)
            while len(self._store) > self._maxsize:
                self._store.popitem(last=False)

    def delete(self, key: str) -> None:
        with self._lock:
            self._store.pop(key, None)

    def clear(self) -> None:
        with self._lock:
            self._store.clear()


token_claims_cache = TTLCache(maxsize=512)
public_stats_cache = TTLCache(maxsize=64)


def apply_http_cache(
    request: Request,
    response: Response,
    payload: Any,
    *,
    cache_control: str,
    vary: str = "Authorization",
) -> Response | Any:
    """Attach ETag & Cache-Control headers and return 304 Not Modified when ETag matches."""
    encoded = jsonable_encoder(payload)
    digest = hashlib.sha256(
        json.dumps(encoded, sort_keys=True, separators=(",", ":")).encode("utf-8")
    ).hexdigest()[:24]
    etag = f'W/"{digest}"'

    if_none_match = request.headers.get("if-none-match")
    if if_none_match and etag in {tag.strip() for tag in if_none_match.split(",")}:
        return Response(
            status_code=304,
            headers={
                "ETag": etag,
                "Cache-Control": cache_control,
                "Vary": vary,
            },
        )

    response.headers["ETag"] = etag
    response.headers["Cache-Control"] = cache_control
    response.headers["Vary"] = vary
    return payload

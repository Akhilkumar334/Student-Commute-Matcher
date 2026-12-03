"""Canonical campus coordinates, timezone, and TTL constants."""

from __future__ import annotations

from datetime import timedelta
from zoneinfo import ZoneInfo

CAMPUS_TZ = ZoneInfo("Asia/Kolkata")

DEFAULT_CAMPUS_NAME = "RBU Campus"
DEFAULT_HOME_AREA = "Palampur"

DEFAULT_ORIGIN_LAT = 32.1109
DEFAULT_ORIGIN_LNG = 76.5363
DEFAULT_DEST_LAT = 32.1248
DEFAULT_DEST_LNG = 76.5588

# Document TTL window for ephemeral Firestore collections (notifications, rebalance_events, closed requests)
EPHEMERAL_TTL_DELTA = timedelta(days=30)

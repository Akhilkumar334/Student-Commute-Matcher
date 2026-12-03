"""Application configuration loaded from .env and .env.local files."""

import json
import os
from functools import lru_cache
from pathlib import Path
from typing import Annotated

from pydantic import field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

ROOT_DIR = Path(__file__).resolve().parents[3]
BACKEND_DIR = Path(__file__).resolve().parents[2]
IS_SERVERLESS = bool(
    os.environ.get("VERCEL")
    or os.environ.get("VERCEL_ENV")
    or os.environ.get("AWS_LAMBDA_FUNCTION_NAME")
)
UPLOAD_ROOT = Path("/tmp/uploads") if IS_SERVERLESS else ROOT_DIR / "uploads"


def _strip_outer_quotes(value: str) -> str:
    """Strip matching surrounding single or double quotes from pasted env values."""
    stripped = value.strip()
    if len(stripped) >= 2 and stripped[0] == stripped[-1] and stripped[0] in ("'", '"'):
        return stripped[1:-1].strip()
    return stripped


class Settings(BaseSettings):
    """Runtime settings for FastAPI, Firebase Auth, and Cloud Firestore."""

    model_config = SettingsConfigDict(
        env_file=(
            str(ROOT_DIR / ".env"),
            str(ROOT_DIR / ".env.local"),
            str(BACKEND_DIR / ".env"),
            str(BACKEND_DIR / ".env.local"),
        ),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "CommuteX API"
    API_V1_PREFIX: str = "/api/v1"
    AUTH_DEV_MODE: bool = False
    FIREBASE_PROJECT_ID: str = ""
    FIREBASE_STORAGE_BUCKET: str = ""
    VITE_FIREBASE_STORAGE_BUCKET: str = ""
    FIREBASE_CREDENTIALS_JSON: str = ""
    FIREBASE_SERVICE_ACCOUNT_KEY: str = ""
    CORS_ORIGINS: Annotated[list[str], NoDecode] = [
        "http://localhost:8443",
        "http://127.0.0.1:8443",
        "http://localhost:5173",
    ]
    ADMIN_IDS: Annotated[list[str], NoDecode] = []
    ADMIN_EMAILS: Annotated[list[str], NoDecode] = []
    VERCEL: str = ""

    @property
    def service_account_raw(self) -> str:
        """Return whichever Firebase service-account env variable is populated."""
        return _strip_outer_quotes(self.FIREBASE_CREDENTIALS_JSON or self.FIREBASE_SERVICE_ACCOUNT_KEY)

    @property
    def storage_bucket_name(self) -> str:
        """Return configured Firebase Storage bucket name if available."""
        raw = _strip_outer_quotes(self.FIREBASE_STORAGE_BUCKET or self.VITE_FIREBASE_STORAGE_BUCKET)
        if raw:
            return raw
        if self.FIREBASE_PROJECT_ID:
            return f"{self.FIREBASE_PROJECT_ID}.firebasestorage.app"
        return ""

    @field_validator("FIREBASE_PROJECT_ID", "FIREBASE_STORAGE_BUCKET", "VITE_FIREBASE_STORAGE_BUCKET", mode="before")
    @classmethod
    def strip_string_quotes(cls, value: str) -> str:
        if isinstance(value, str):
            return _strip_outer_quotes(value)
        return value

    @field_validator("CORS_ORIGINS", "ADMIN_IDS", "ADMIN_EMAILS", mode="before")
    @classmethod
    def parse_string_list(cls, value: str | list[str]) -> list[str]:
        if isinstance(value, str):
            stripped = _strip_outer_quotes(value)
            if not stripped:
                return []
            if stripped.startswith("["):
                try:
                    parsed = json.loads(stripped)
                    if isinstance(parsed, list):
                        return [str(item).strip() for item in parsed if str(item).strip()]
                except json.JSONDecodeError:
                    pass
            return [
                _strip_outer_quotes(item)
                for item in stripped.split(",")
                if _strip_outer_quotes(item)
            ]
        return value


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings."""
    return Settings()

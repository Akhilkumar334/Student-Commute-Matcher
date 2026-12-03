"""Application configuration loaded from .env and .env.local files."""

import json
import os
from functools import lru_cache
from pathlib import Path

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT_DIR = Path(__file__).resolve().parents[3]
BACKEND_DIR = Path(__file__).resolve().parents[2]
UPLOAD_ROOT = Path("/tmp/uploads") if os.environ.get("VERCEL") else ROOT_DIR / "uploads"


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
    FIREBASE_CREDENTIALS_JSON: str = ""
    FIREBASE_SERVICE_ACCOUNT_KEY: str = ""
    CORS_ORIGINS: list[str] = [
        "http://localhost:8443",
        "http://127.0.0.1:8443",
        "http://localhost:5173",
    ]
    VERCEL: str = ""

    @property
    def service_account_raw(self) -> str:
        """Return whichever Firebase service-account env variable is populated."""
        return (self.FIREBASE_CREDENTIALS_JSON or self.FIREBASE_SERVICE_ACCOUNT_KEY).strip()

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def parse_cors_origins(cls, value: str | list[str]) -> list[str]:
        if isinstance(value, str):
            stripped = value.strip()
            if stripped.startswith("["):
                return json.loads(stripped)
            return [item.strip() for item in stripped.split(",") if item.strip()]
        return value


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings."""
    return Settings()

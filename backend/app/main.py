"""FastAPI application entrypoint for CommuteX (Firebase + Vercel)."""

from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.api.v1.router import api_router
from app.core.config import UPLOAD_ROOT, get_settings

settings = get_settings()
try:
    UPLOAD_ROOT.mkdir(parents=True, exist_ok=True)
    effective_upload_root = UPLOAD_ROOT
except OSError:
    effective_upload_root = Path("/tmp/uploads")
    effective_upload_root.mkdir(parents=True, exist_ok=True)

app = FastAPI(
    title=settings.APP_NAME,
    version="0.2.0",
    description="Backend API for Student Commute Matcher (CommuteX) powered by Firebase + Vercel",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router, prefix=settings.API_V1_PREFIX)
app.mount("/uploads", StaticFiles(directory=str(effective_upload_root)), name="uploads")
app.mount(
    f"{settings.API_V1_PREFIX}/uploads",
    StaticFiles(directory=str(effective_upload_root)),
    name="api_uploads",
)

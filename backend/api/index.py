"""Vercel Python Serverless ASGI entrypoint (for optional all-in-Vercel deployment)."""

from app.main import app

__all__ = ["app"]

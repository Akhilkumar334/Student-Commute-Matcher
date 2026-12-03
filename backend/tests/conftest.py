"""Pytest fixtures providing an isolated in-memory Firestore store and AsyncClient."""

from __future__ import annotations

from collections.abc import AsyncGenerator

import pytest
from httpx import ASGITransport, AsyncClient

from app.core.config import get_settings
from app.core.store import MemoryStore, get_store
from app.main import app
from app.seeds.seed_demo import seed_demo_data


@pytest.fixture
async def memory_store() -> AsyncGenerator[MemoryStore, None]:
    """Create a fresh seeded MemoryStore and enable AUTH_DEV_MODE for tests."""
    settings = get_settings()
    prev_dev_mode = settings.AUTH_DEV_MODE
    settings.AUTH_DEV_MODE = True

    store = MemoryStore()
    await seed_demo_data(store)
    yield store

    settings.AUTH_DEV_MODE = prev_dev_mode


@pytest.fixture
async def client(memory_store: MemoryStore) -> AsyncGenerator[AsyncClient, None]:
    """Return an HTTPX AsyncClient wired to the test MemoryStore."""
    app.dependency_overrides[get_store] = lambda: memory_store
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as async_client:
        yield async_client
    app.dependency_overrides.clear()

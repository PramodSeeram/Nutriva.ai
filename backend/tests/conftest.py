"""Shared pytest fixtures using isolated temporary SQLite databases."""

from __future__ import annotations

from pathlib import Path
from typing import Dict

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core.auth import create_dev_jwt
from app.core.config import Settings, get_settings
from app.core.database import NutrivaRepository, get_repo
from app.routers import auth_gate, meals, nutrition


@pytest.fixture()
def test_settings(tmp_path: Path) -> Settings:
    """Return isolated dev Settings backed by a temporary SQLite file."""
    db_file = tmp_path / "test_nutriva.db"
    return Settings(
        ENV="test",
        FAMILY_INVITE_CODE="NUTRIVA-FAMILY-2026",
        CRON_SECRET="test-cron-secret",
        JWT_DEV_SECRET="test-jwt-secret-key-for-unit-tests-only",
        LOCAL_DB_PATH=str(db_file),
        SUPABASE_URL="",
        SUPABASE_SERVICE_ROLE_KEY="",
        AZURE_OPENAI_ENDPOINT="",
        AZURE_OPENAI_API_KEY="",
        AZURE_SPEECH_KEY="",
    )


@pytest.fixture()
def repo(test_settings: Settings) -> NutrivaRepository:
    """Return initialized NutrivaRepository on temp SQLite DB."""
    return NutrivaRepository(settings=test_settings)


@pytest.fixture()
def api_client(test_settings: Settings, repo: NutrivaRepository) -> TestClient:
    """Return FastAPI TestClient with dependency-overridden test settings and repo."""
    try:
        from app.main import app as main_app  # type: ignore

        app = main_app
    except ImportError:
        app = FastAPI(title="Nutriva.ai Test Harness")
        app.include_router(auth_gate.router)
        app.include_router(nutrition.router)
        app.include_router(meals.router)

    app.dependency_overrides[get_settings] = lambda: test_settings
    app.dependency_overrides[get_repo] = lambda: repo
    with TestClient(app) as client:
        yield client
    app.dependency_overrides.clear()


@pytest.fixture()
def auth_headers(test_settings: Settings) -> Dict[str, str]:
    """Return Authorization Bearer header for a test user."""
    token = create_dev_jwt("test-user-1", "test@nutriva.local", settings=test_settings)
    return {"Authorization": f"Bearer {token}"}

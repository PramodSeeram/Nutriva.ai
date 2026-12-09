"""Tests for 14-day adaptive TDEE (>=11-day gate, +/-1000 clamp, calorie floors), Fitbit PKCE, and Cron coach routes."""

from __future__ import annotations

from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient

from app.core.auth import create_dev_jwt
from app.core.config import Settings, get_settings
from app.core.database import NutrivaRepository
from app.main import app
from app.services.adaptive_tdee import calculate_adaptive_tdee


def _build_14d_inputs(ref: date, start_weights: list[float], end_weights: list[float], cals: int):
    weights: dict[str, float] = {}
    calories: dict[str, int] = {}
    start_day = ref - timedelta(days=13)
    for i, w in enumerate(start_weights):
        d_str = (start_day + timedelta(days=i)).isoformat()
        weights[d_str] = w
        calories[d_str] = cals
    for i, w in enumerate(end_weights):
        d_str = (start_day + timedelta(days=7 + i)).isoformat()
        weights[d_str] = w
        calories[d_str] = cals
    return weights, calories


def test_adaptive_tdee_requires_at_least_11_days() -> None:
    ref = date(2026, 12, 14)
    # Only 10 logged days -> insufficient
    weights, calories = _build_14d_inputs(
        ref,
        start_weights=[89.0, 88.9, 88.8, 88.7, 88.6],
        end_weights=[88.4, 88.3, 88.2, 88.1, 88.0],
        cals=2000,
    )
    res = calculate_adaptive_tdee(weights, calories, current_calorie_target=2000, reference_date=ref)
    assert res["sufficient_data"] is False
    assert res["logged_days"] == 10
    assert res["estimated_real_tdee"] is None


def test_adaptive_tdee_formula_and_outlier_clamp() -> None:
    ref = date(2026, 12, 14)
    # 12 logged days: start 7d avg = 89.0, end 7d avg = 88.5 -> 0.5 kg/wk loss -> +550 kcal above 2000 = 2550
    weights, calories = _build_14d_inputs(
        ref,
        start_weights=[89.0] * 6,
        end_weights=[88.5] * 6,
        cals=2000,
    )
    res = calculate_adaptive_tdee(weights, calories, current_calorie_target=2000, reference_date=ref)
    assert res["sufficient_data"] is True
    assert res["logged_days"] == 12
    assert res["weight_lost_per_week_kg"] == pytest.approx(0.5, abs=1e-3)
    assert res["estimated_real_tdee"] == 2550

    # Outlier clamp: extreme 3.0 kg/wk drop (+3300 raw) clamped to +1000 -> 2000 + 1000 = 3000
    w_out, c_out = _build_14d_inputs(
        ref,
        start_weights=[90.0] * 6,
        end_weights=[87.0] * 6,
        cals=2000,
    )
    clamped = calculate_adaptive_tdee(w_out, c_out, current_calorie_target=2000, reference_date=ref)
    assert clamped["estimated_real_tdee"] == 3000

    # Negative outlier clamp: extreme +3.0 kg/wk gain (-3300 raw) clamped to -1000 -> 2000 - 1000 = 1000
    w_neg, c_neg = _build_14d_inputs(
        ref,
        start_weights=[87.0] * 6,
        end_weights=[90.0] * 6,
        cals=2000,
    )
    clamped_neg = calculate_adaptive_tdee(w_neg, c_neg, current_calorie_target=2000, reference_date=ref)
    assert clamped_neg["estimated_real_tdee"] == 1000


def test_adaptive_tdee_recommendations_obey_calorie_floors() -> None:
    ref = date(2026, 12, 14)
    # Stalled male already at 1500 kcal floor -> cannot drop below 1500, adds +1500 steps instead
    weights, calories = _build_14d_inputs(
        ref,
        start_weights=[85.0] * 6,
        end_weights=[85.0] * 6,
        cals=1500,
    )
    male_floor = calculate_adaptive_tdee(
        weights,
        calories,
        current_calorie_target=1500,
        current_steps_target=9000,
        gender="male",
        goal_type="fat_loss",
        reference_date=ref,
    )
    assert male_floor["recommended_calorie_target"] == 1500
    assert male_floor["steps_delta"] == 1500
    assert male_floor["recommended_steps_target"] == 10500

    # Stalled female at 1400 kcal -> cuts -120 to 1280 (above 1200 floor)
    female_cut = calculate_adaptive_tdee(
        weights,
        calories,
        current_calorie_target=1400,
        current_steps_target=8000,
        gender="female",
        goal_type="fat_loss",
        reference_date=ref,
    )
    assert female_cut["recommended_calorie_target"] == 1280
    assert female_cut["calorie_delta"] == -120

    # Stalled female at 1200 kcal floor -> holds 1200 and adds +1500 steps
    female_floor = calculate_adaptive_tdee(
        weights,
        calories,
        current_calorie_target=1200,
        current_steps_target=8000,
        gender="female",
        goal_type="fat_loss",
        reference_date=ref,
    )
    assert female_floor["recommended_calorie_target"] == 1200
    assert female_floor["recommended_steps_target"] == 9500


def test_cron_secret_coach_and_fitbit_pkce_routes(tmp_path) -> None:
    cfg = Settings(
        ENV="test",
        CRON_SECRET="super-cron-secret",
        JWT_DEV_SECRET="test-jwt-secret-key-for-unit-tests-only",
        LOCAL_DB_PATH=str(tmp_path / "phase3_routes.db"),
        FITBIT_CLIENT_ID="test-fitbit-client",
    )
    repo = NutrivaRepository(settings=cfg)
    repo.ensure_profile("p3-user", "p3@nutriva.local")
    app.dependency_overrides[get_settings] = lambda: cfg
    token = create_dev_jwt(user_id="p3-user", email="p3@nutriva.local", settings=cfg)
    jwt_headers = {"Authorization": f"Bearer {token}"}
    cron_headers = {"X-Cron-Secret": "super-cron-secret"}

    try:
        with TestClient(app) as client:
            # Missing cron secret -> 401
            assert client.post("/api/coach/nightly-update").status_code == 401
            assert client.post("/api/coach/weekly-tdee", headers={"X-Cron-Secret": "wrong"}).status_code == 401

            # Valid cron secret -> 200
            nightly = client.post("/api/coach/nightly-update", headers=cron_headers)
            assert nightly.status_code == 200
            assert nightly.json()["updated_count"] >= 1

            weekly = client.post("/api/coach/weekly-tdee", headers=cron_headers)
            assert weekly.status_code == 200

            nudges_cron = client.post("/api/coach/nudges", headers=cron_headers)
            assert nudges_cron.status_code == 200

            # JWT-protected user nudges & push subscribe
            my_nudges = client.get("/api/coach/nudges/me", headers=jwt_headers)
            assert my_nudges.status_code == 200
            assert isinstance(my_nudges.json(), list)

            sub = client.post(
                "/api/coach/push-subscribe",
                headers=jwt_headers,
                json={"subscription": {"endpoint": "https://push.example/123", "keys": {"p256dh": "abc", "auth": "xyz"}}},
            )
            assert sub.status_code == 200
            assert sub.json()["status"] == "subscribed"

            # Fitbit PKCE connect & status
            fb_status = client.get("/api/fitbit/status", headers=jwt_headers)
            assert fb_status.status_code == 200
            assert fb_status.json()["configured"] is True
            assert fb_status.json()["connected"] is False

            fb_connect = client.post("/api/fitbit/connect", headers=jwt_headers)
            assert fb_connect.status_code == 200
            assert "code_challenge_method=S256" in fb_connect.json()["authorize_url"]
    finally:
        app.dependency_overrides.clear()

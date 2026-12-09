"""Tests for deterministic progressive overload (+5/+10 lbs, +2.5/+5 kg) and <5.5h sleep override."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.core.auth import create_dev_jwt
from app.core.config import Settings, get_settings
from app.core.database import NutrivaRepository, today_ist
from app.main import app
from app.services.progressive_overload import compute_overload_recommendation


@pytest.fixture()
def overload_client(tmp_path):
    cfg = Settings(
        ENV="test",
        JWT_DEV_SECRET="test-jwt-secret-key-for-unit-tests-only",
        LOCAL_DB_PATH=str(tmp_path / "overload_test.db"),
    )
    repo = NutrivaRepository(settings=cfg)
    app.dependency_overrides[get_settings] = lambda: cfg
    token = create_dev_jwt(user_id="ol-user", email="ol@nutriva.local", settings=cfg)
    with TestClient(app) as client:
        yield client, {"Authorization": f"Bearer {token}"}, repo
    app.dependency_overrides.clear()


def test_upper_and_lower_body_increments_and_warmup_ignored() -> None:
    upper_machine = {"id": "precor_lat_pulldown", "name": "Precor Lat Pulldown", "body_region": "upper"}
    lower_machine = {"id": "hs_v_squat", "name": "Hammer Strength V-Squat", "body_region": "lower"}

    # Warmup set has 5 reps (< 12), working sets all hit 12 -> upper body +2.5 kg / +5 lbs
    upper_log = [
        {
            "logged_at": "2026-12-08T10:00:00Z",
            "exercise_name": "Precor Lat Pulldown",
            "best_set_weight_kg": 60.0,
            "sets": [
                {"set_type": "warmup", "reps": 5, "total_effective_kg": 30.0},
                {"set_type": "working", "reps": 12, "total_effective_kg": 60.0},
                {"set_type": "working", "reps": 12, "total_effective_kg": 60.0},
            ],
        }
    ]
    rec_kg = compute_overload_recommendation(
        "precor_lat_pulldown", upper_log, machine=upper_machine, display_unit="kg", target_rep_max=12, sleep_hours=7.5
    )
    assert rec_kg["action"] == "increase"
    assert rec_kg["delta_kg"] == 2.5
    assert rec_kg["recommended_weight_kg"] == 62.5

    rec_lbs = compute_overload_recommendation(
        "precor_lat_pulldown", upper_log, machine=upper_machine, display_unit="lbs", target_rep_max=12, sleep_hours=7.5
    )
    assert rec_lbs["action"] == "increase"
    assert rec_lbs["delta_lbs"] == 5.0

    # Lower body all working sets hit target_rep_max=10 -> +5 kg / +10 lbs
    lower_log = [
        {
            "logged_at": "2026-12-08T10:00:00Z",
            "exercise_name": "Hammer Strength V-Squat",
            "best_set_weight_kg": 100.0,
            "sets": [
                {"set_type": "working", "reps": 10, "total_effective_kg": 100.0},
                {"set_type": "working", "reps": 10, "total_effective_kg": 100.0},
            ],
        }
    ]
    low_kg = compute_overload_recommendation(
        "hs_v_squat", lower_log, machine=lower_machine, display_unit="kg", target_rep_max=10, sleep_hours=7.0
    )
    assert low_kg["action"] == "increase"
    assert low_kg["delta_kg"] == 5.0
    assert low_kg["recommended_weight_kg"] == 105.0

    low_lbs = compute_overload_recommendation(
        "hs_v_squat", lower_log, machine=lower_machine, display_unit="lbs", target_rep_max=10, sleep_hours=7.0
    )
    assert low_lbs["action"] == "increase"
    assert low_lbs["delta_lbs"] == 10.0


def test_hold_when_reps_short() -> None:
    upper_machine = {"id": "precor_lat_pulldown", "name": "Precor Lat Pulldown", "body_region": "upper"}
    logs = [
        {
            "logged_at": "2026-12-08T10:00:00Z",
            "best_set_weight_kg": 60.0,
            "sets": [
                {"set_type": "working", "reps": 12, "total_effective_kg": 60.0},
                {"set_type": "working", "reps": 10, "total_effective_kg": 60.0},
            ],
        }
    ]
    rec = compute_overload_recommendation(
        "precor_lat_pulldown", logs, machine=upper_machine, display_unit="kg", target_rep_max=12, sleep_hours=8.0
    )
    assert rec["action"] == "hold"
    assert rec["delta_kg"] == 0.0
    assert rec["recommended_weight_kg"] == 60.0


def test_sleep_under_5_5h_triggers_15pct_recovery_override_and_endpoints(overload_client) -> None:
    client, headers, repo = overload_client
    today_str = today_ist().isoformat()

    # Log a Precor Lat Pulldown session at 80 kg x 12
    log_resp = client.post(
        "/api/workouts/sessions",
        headers=headers,
        json={
            "machine_id": "precor_lat_pulldown",
            "exercise_name": "Precor Lat Pulldown",
            "input_unit": "kg",
            "sets": [
                {"set_number": 1, "set_type": "working", "entered_weight": 80, "entered_unit": "kg", "reps": 12},
                {"set_number": 2, "set_type": "working", "entered_weight": 80, "entered_unit": "kg", "reps": 12},
            ],
        },
    )
    assert log_resp.status_code == 201

    # Log 5.0h sleep (< 5.5h)
    repo.upsert_daily_metrics("ol-user", today_str, {"sleep_hours": 5.0})

    banner = client.get("/api/workouts/recovery-banner", headers=headers)
    assert banner.status_code == 200
    b_data = banner.json()
    assert b_data["sleep_override_active"] is True
    assert b_data["sleep_hours"] == 5.0
    assert b_data["reduction_percent"] == 15

    prog = client.get("/api/workouts/progress/precor_lat_pulldown?unit=kg", headers=headers)
    assert prog.status_code == 200
    ol = prog.json()["overload_recommendation"]
    assert ol["action"] == "recovery_reduce"
    assert ol["sleep_override_active"] is True
    assert ol["recommended_weight_kg"] == pytest.approx(80.0 * 0.85, abs=0.01)

    # Sleep >= 5.5h clears override and resumes normal +2.5 kg progression
    repo.upsert_daily_metrics("ol-user", today_str, {"sleep_hours": 6.5})
    banner_ok = client.get("/api/workouts/recovery-banner", headers=headers)
    assert banner_ok.json()["sleep_override_active"] is False
    prog_ok = client.get("/api/workouts/progress/precor_lat_pulldown?unit=kg", headers=headers)
    assert prog_ok.json()["overload_recommendation"]["action"] == "increase"
    assert prog_ok.json()["overload_recommendation"]["delta_kg"] == 2.5

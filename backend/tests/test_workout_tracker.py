"""Comprehensive tests for mixed lbs/kg strength tracking, load modes, 1RM, PRs, and workout routes."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.core.auth import create_dev_jwt
from app.core.config import Settings, get_settings
from app.core.database import NutrivaRepository
from app.main import app
from app.services.azure_openai import analyze_meal_with_ai
from app.services.workout_tracker import (
    KG_PER_LB,
    compute_effective_weight_kg,
    epley_1rm_kg,
    kg_to_lbs,
    lbs_to_kg,
    process_workout_sets,
)


@pytest.fixture()
def workout_client(tmp_path):
    db_file = str(tmp_path / "workouts_test.db")
    cfg = Settings(
        ENV="test",
        JWT_DEV_SECRET="test-jwt-secret-key-for-unit-tests-only",
        LOCAL_DB_PATH=db_file,
        SUPABASE_URL="",
        SUPABASE_SERVICE_ROLE_KEY="",
        AZURE_OPENAI_ENDPOINT="",
        AZURE_OPENAI_API_KEY="",
    )
    repo = NutrivaRepository(settings=cfg)
    repo.ensure_profile("lifter-1", "lifter1@nutriva.local")
    repo.update_profile("lifter-1", {"current_weight_kg": 88.8})  # bodyweight_assist math below depends on it
    app.dependency_overrides[get_settings] = lambda: cfg
    token = create_dev_jwt(user_id="lifter-1", email="lifter1@nutriva.local", settings=cfg)
    with TestClient(app) as client:
        yield client, {"Authorization": f"Bearer {token}"}, repo
    app.dependency_overrides.clear()


def test_exact_kg_per_lb_constant_and_zero_drift() -> None:
    assert KG_PER_LB == 0.45359237
    assert lbs_to_kg(100.0) == pytest.approx(45.359237, abs=1e-9)
    assert kg_to_lbs(lbs_to_kg(54.0)) == pytest.approx(54.0, abs=1e-9)
    assert lbs_to_kg(54.0) == pytest.approx(24.494, abs=1e-3)


def test_all_five_load_modes() -> None:
    # 1. per_side bilateral: added*2 + start_kg*2 when include_start_weight=True
    added_kg, eff_kg = compute_effective_weight_kg(
        entered_weight=45.0,
        entered_unit="lbs",
        load_mode="per_side",
        include_start_weight=True,
        start_weight_kg=4.5,  # Hammer Strength Iso-Lateral Shoulder Press (10 lbs / 4.5 kg per side)
        bilateral=True,
    )
    assert added_kg == pytest.approx(45.0 * KG_PER_LB, abs=1e-3)
    assert eff_kg == pytest.approx(2 * (45.0 * KG_PER_LB) + 2 * 4.5, abs=1e-3)

    # per_side without start weight
    _, eff_no_start = compute_effective_weight_kg(
        entered_weight=45.0,
        entered_unit="lbs",
        load_mode="per_side",
        include_start_weight=False,
        start_weight_kg=4.5,
        bilateral=True,
    )
    assert eff_no_start == pytest.approx(2 * (45.0 * KG_PER_LB), abs=1e-3)

    # 2. total_added: Hammer Strength V-Squat (54 lbs / 24.5 kg start)
    v_added, v_eff = compute_effective_weight_kg(
        entered_weight=90.0,
        entered_unit="lbs",
        load_mode="total_added",
        include_start_weight=True,
        start_weight_kg=24.5,
    )
    assert v_added == pytest.approx(90.0 * KG_PER_LB, abs=1e-3)
    assert v_eff == pytest.approx(90.0 * KG_PER_LB + 24.5, abs=1e-3)

    # 3. pin_stack
    p_added, p_eff = compute_effective_weight_kg(
        entered_weight=55.0,
        entered_unit="kg",
        load_mode="pin_stack",
        include_start_weight=True,
        start_weight_kg=10.0,  # ignored for pin_stack
    )
    assert p_added == 55.0
    assert p_eff == 55.0

    # 4. bodyweight_assist: lower assistance => higher effective load
    _, assist_30 = compute_effective_weight_kg(
        entered_weight=30.0,
        entered_unit="kg",
        load_mode="bodyweight_assist",
        user_current_weight_kg=88.8,
    )
    _, assist_20 = compute_effective_weight_kg(
        entered_weight=20.0,
        entered_unit="kg",
        load_mode="bodyweight_assist",
        user_current_weight_kg=88.8,
    )
    _, assist_clamp = compute_effective_weight_kg(
        entered_weight=120.0,
        entered_unit="kg",
        load_mode="bodyweight_assist",
        user_current_weight_kg=88.8,
    )
    assert assist_30 == pytest.approx(58.8, abs=1e-3)
    assert assist_20 == pytest.approx(68.8, abs=1e-3)
    assert assist_20 > assist_30
    assert assist_clamp == 0.0

    # 5. cardio
    _, cardio_eff = compute_effective_weight_kg(
        entered_weight=10.0,
        entered_unit="kg",
        load_mode="cardio",
    )
    assert cardio_eff == 0.0


def test_warmup_excluded_and_epley_1rm() -> None:
    assert epley_1rm_kg(100.0, 1) == 100.0
    assert epley_1rm_kg(100.0, 10) == pytest.approx(133.3333, abs=1e-3)
    assert epley_1rm_kg(0.0, 10) == 0.0

    result = process_workout_sets(
        sets=[
            {"set_number": 1, "set_type": "warmup", "entered_weight": 80.0, "entered_unit": "kg", "reps": 10},
            {"set_number": 2, "set_type": "working", "entered_weight": 50.0, "entered_unit": "kg", "reps": 10},
            {"set_number": 3, "set_type": "working", "entered_weight": 60.0, "entered_unit": "kg", "reps": 1},
        ],
        load_mode="pin_stack",
    )
    # Warmup (80kg) MUST NOT affect working sets, volume, best set, 1RM, or PRs
    assert result["total_working_sets"] == 2
    assert result["sets"][0]["is_pr"] is False
    assert result["sets"][0]["volume_kg"] == 0.0
    assert result["sets"][0]["estimated_1rm_kg"] == 0.0
    assert result["best_set_weight_kg"] == 60.0
    # 50 * (1 + 10/30) = 66.6667 > 60.0 (1 rep)
    assert result["estimated_1rm_kg"] == pytest.approx(66.6667, abs=1e-3)
    assert result["total_volume_kg"] == pytest.approx(50.0 * 10 + 60.0 * 1, abs=1e-3)


def test_cross_unit_pr_detection_and_dual_storage(workout_client) -> None:
    client, headers, _ = workout_client

    # Session 1 on V-Squat in lbs: 100 lbs added + 24.5 kg start = 69.8592 kg for 8 reps
    resp1 = client.post(
        "/api/workouts/sessions",
        headers=headers,
        json={
            "machine_id": "hs_v_squat",
            "exercise_name": "Hammer Strength V-Squat",
            "input_unit": "lbs",
            "include_start_weight": True,
            "sets": [
                {"set_number": 1, "set_type": "warmup", "entered_weight": 45, "entered_unit": "lbs", "reps": 8},
                {"set_number": 2, "set_type": "working", "entered_weight": 100, "entered_unit": "lbs", "reps": 8},
            ],
        },
    )
    assert resp1.status_code == 201
    data1 = resp1.json()
    assert data1["pr_earned"] is True
    working1 = data1["session"]["sets"][1]
    assert working1["entered_weight"] == 100
    assert working1["entered_unit"] == "lbs"
    assert working1["normalized_added_kg"] == pytest.approx(100 * KG_PER_LB, abs=1e-3)
    assert working1["total_effective_kg"] == pytest.approx(100 * KG_PER_LB + 24.5, abs=1e-3)

    # Session 2 on V-Squat in kg: 45 kg added (< 100 lbs = 45.359 kg) for 8 reps -> NOT a PR
    resp2 = client.post(
        "/api/workouts/sessions",
        headers=headers,
        json={
            "machine_id": "hs_v_squat",
            "exercise_name": "Hammer Strength V-Squat",
            "input_unit": "kg",
            "include_start_weight": True,
            "sets": [
                {"set_number": 1, "set_type": "working", "entered_weight": 45, "entered_unit": "kg", "reps": 8},
            ],
        },
    )
    assert resp2.status_code == 201
    assert resp2.json()["pr_earned"] is False

    # Session 3 on V-Squat in kg: 50 kg added (> 100 lbs = 45.359 kg) -> TRUE PR
    resp3 = client.post(
        "/api/workouts/sessions",
        headers=headers,
        json={
            "machine_id": "hs_v_squat",
            "exercise_name": "Hammer Strength V-Squat",
            "input_unit": "kg",
            "include_start_weight": True,
            "sets": [
                {"set_number": 1, "set_type": "working", "entered_weight": 50, "entered_unit": "kg", "reps": 8},
            ],
        },
    )
    assert resp3.status_code == 201
    assert resp3.json()["pr_earned"] is True

    # Progress endpoint converts across lbs and kg consistently
    prog_lbs = client.get("/api/workouts/progress/hs_v_squat?unit=lbs", headers=headers)
    assert prog_lbs.status_code == 200
    p_data = prog_lbs.json()
    assert p_data["total_sessions"] == 3
    assert p_data["best_set_weight_kg"] == pytest.approx(50.0 + 24.5, abs=1e-3)
    assert p_data["best_set_weight_display"] == pytest.approx((50.0 + 24.5) / KG_PER_LB, abs=0.1)


def test_bodyweight_assist_progression_pr(workout_client) -> None:
    client, headers, _ = workout_client

    # Week 1: 30 kg assistance (88.8 - 30 = 58.8 kg effective)
    r1 = client.post(
        "/api/workouts/sessions",
        headers=headers,
        json={
            "machine_id": "lf_assist_dip_chin",
            "exercise_name": "Life Fitness Assist Dip / Chin",
            "input_unit": "kg",
            "sets": [{"set_number": 1, "set_type": "working", "entered_weight": 30, "entered_unit": "kg", "reps": 8}],
        },
    )
    assert r1.status_code == 201
    assert r1.json()["session"]["best_set_weight_kg"] == pytest.approx(58.8, abs=1e-2)

    # Week 2: 20 kg assistance (88.8 - 20 = 68.8 kg effective -> PR!)
    r2 = client.post(
        "/api/workouts/sessions",
        headers=headers,
        json={
            "machine_id": "lf_assist_dip_chin",
            "exercise_name": "Life Fitness Assist Dip / Chin",
            "input_unit": "kg",
            "sets": [{"set_number": 1, "set_type": "working", "entered_weight": 20, "entered_unit": "kg", "reps": 8}],
        },
    )
    assert r2.status_code == 201
    assert r2.json()["pr_earned"] is True
    assert r2.json()["session"]["best_set_weight_kg"] == pytest.approx(68.8, abs=1e-2)


def test_machines_presets_joint_pain_and_external_sync(workout_client) -> None:
    client, headers, repo = workout_client

    machines = client.get("/api/workouts/machines", headers=headers)
    assert machines.status_code == 200
    assert machines.json()["count"] >= 20

    # Enable joint_pain flag and verify presets swap high_impact / axial_load exercises
    repo.update_profile("lifter-1", {"medical_flags": {"joint_pain": True}})
    presets = client.get("/api/workouts/presets", headers=headers)
    assert presets.status_code == 200
    payload = presets.json()
    assert payload["joint_pain_active"] is True
    split = payload["presets"][0]
    tue_ids = [e["machine_id"] for e in split["days"]["tue"]["exercises"]]
    assert "hs_v_squat" not in tue_ids

    # External sync via Life Fitness QR/NFC
    ext = client.post(
        "/api/workouts/sync-external",
        headers=headers,
        json={
            "source": "life_fitness_qr",
            "qr_nfc_payload": "lf_leg_extension:station-04",
            "exercise_name": "Life Fitness Leg Extension",
            "input_unit": "lbs",
            "sets": [{"set_number": 1, "set_type": "working", "entered_weight": 110, "entered_unit": "lbs", "reps": 12}],
        },
    )
    assert ext.status_code == 201
    assert ext.json()["session"]["machine_id"] == "lf_leg_extension"
    assert ext.json()["session"]["source"] == "life_fitness_qr"


def test_hammer_strength_per_side_and_health_route(workout_client) -> None:
    client, headers, _ = workout_client
    health = client.get("/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"

    # Hammer Strength Iso-Lateral Shoulder Press: 10 lbs / 4.5 kg per side
    resp = client.post(
        "/api/workouts/sessions",
        headers=headers,
        json={
            "machine_id": "hs_iso_shoulder_press",
            "exercise_name": "Hammer Strength Iso-Lateral Shoulder Press",
            "input_unit": "lbs",
            "include_start_weight": True,
            "sets": [
                {"set_number": 1, "set_type": "working", "entered_weight": 45, "entered_unit": "lbs", "reps": 10},
            ],
        },
    )
    assert resp.status_code == 201
    s = resp.json()["session"]["sets"][0]
    assert s["total_effective_kg"] == pytest.approx(2 * (45 * KG_PER_LB) + 2 * 4.5, abs=1e-2)


async def test_azure_openai_local_ifct_and_antibluff(tmp_path) -> None:
    from fastapi import HTTPException

    cfg = Settings(
        ENV="test",
        LOCAL_DB_PATH=str(tmp_path / "ai_test.db"),
        AZURE_OPENAI_ENDPOINT="",
        AZURE_OPENAI_API_KEY="",
    )
    repo = NutrivaRepository(settings=cfg)

    matched = await analyze_meal_with_ai(
        repo=repo,
        user_id="ai-user",
        description="2 phulkas and 150g cooked chicken breast",
        preferred_language="en",
        settings=cfg,
    )
    assert matched["confidence"] == "high"
    ids = [it["food_id"] for it in matched["items"]]
    assert "phulka_roti" in ids
    assert "chicken_breast_cooked" in ids

    # Anti-Bluff in Telugu
    low = await analyze_meal_with_ai(
        repo=repo,
        user_id="ai-user",
        description="unrecognized blurry plate",
        preferred_language="te",
        settings=cfg,
    )
    assert low["confidence"] == "low"
    assert low["clarifying_question"]

    # Quota reaches 15 calls/day -> 16th raises HTTP 429
    for _ in range(13):
        await analyze_meal_with_ai(repo=repo, user_id="ai-user", description="2 idlis", settings=cfg)
    with pytest.raises(HTTPException) as exc_info:
        await analyze_meal_with_ai(repo=repo, user_id="ai-user", description="2 idlis", preferred_language="te", settings=cfg)
    assert exc_info.value.status_code == 429



def test_every_machine_ships_a_complete_how_to_guide(workout_client) -> None:
    client, headers, _ = workout_client
    machines = client.get("/api/workouts/machines", headers=headers).json()["machines"]
    builtin = [m for m in machines if not m.get("is_custom")]
    assert len(builtin) == 25
    for m in builtin:
        g = m["guide"]
        assert len(g["setup"]) >= 2 and len(g["steps"]) >= 3 and len(g["mistakes"]) >= 2, m["id"]
        assert g["breathing"] and g["tempo"], m["id"]


def test_parents_preset_activities_have_telugu_guides(workout_client) -> None:
    client, headers, _ = workout_client
    machines = {m["id"]: m for m in client.get("/api/workouts/machines", headers=headers).json()["machines"]}
    presets = client.get("/api/workouts/presets", headers=headers).json()
    presets = presets.get("presets", presets) if isinstance(presets, dict) else presets
    parents = next(p for p in presets if p["id"] == "parents_daily_wellness")
    used = {ex["machine_id"] for day in parents["days"].values() for ex in day.get("exercises", [])}
    for machine_id in used:
        m = machines[machine_id]
        assert m["name_te"], machine_id
        assert len(m["guide_te"]["steps"]) == len(m["guide"]["steps"]), machine_id

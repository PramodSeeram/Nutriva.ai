"""Phase 2 tests: ACCUNIQ BC380 height discrepancy override, bilingual voice intents, and 15-call rate limits."""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest
from fastapi.testclient import TestClient

from app.core.auth import create_dev_jwt
from app.core.config import Settings, get_settings
from app.core.database import NutrivaRepository
from app.main import app


@pytest.fixture()
def phase2_client(tmp_path):
    db_file = str(tmp_path / "phase2_test.db")
    cfg = Settings(
        ENV="test",
        JWT_DEV_SECRET="test-jwt-secret-key-for-unit-tests-only",
        LOCAL_DB_PATH=db_file,
        MAX_DAILY_AI_CALLS=15,
        SUPABASE_URL="",
        SUPABASE_SERVICE_ROLE_KEY="",
        AZURE_OPENAI_ENDPOINT="",
        AZURE_OPENAI_API_KEY="",
        AZURE_SPEECH_KEY="",
    )
    repo = NutrivaRepository(settings=cfg)
    app.dependency_overrides[get_settings] = lambda: cfg
    token = create_dev_jwt(user_id="p2-user", email="p2@nutriva.local", settings=cfg)
    with TestClient(app) as client:
        yield client, {"Authorization": f"Bearer {token}"}, repo, cfg
    app.dependency_overrides.clear()


def test_accuniq_height_discrepancy_override_and_history(phase2_client) -> None:
    client, headers, repo, cfg = phase2_client
    repo.update_profile("p2-user", {"verified_height_cm": 177.8, "age": 23, "gender": "male"})

    mock_ocr_payload = {
        "scan_date": "2026-12-09",
        "machine_model": "ACCUNIQ BC380",
        "scanned_height_cm": 172.6,
        "weight_kg": 88.8,
        "smm_kg": 33.2,
        "body_fat_mass_kg": 29.1,
        "pbf_percent": 32.8,
        "scan_bmi": 29.8,
        "scan_bmr": 1656,
        "segmental_data": {"trunk": {"mass_kg": 24.1, "percent": 102.0}},
    }

    with patch("app.routers.scans.extract_accuniq_scan_with_ai", new=AsyncMock(return_value=mock_ocr_payload)):
        ocr_resp = client.post(
            "/api/scans/accuniq",
            headers=headers,
            json={"image_base64": "ZmFrZV9iYzM4MF9pbWFnZQ=="},
        )
    assert ocr_resp.status_code == 200
    preview = ocr_resp.json()
    assert preview["scanned_height_cm"] == 172.6
    assert preview["verified_height_cm"] == 177.8
    assert preview["height_discrepancy_detected"] is True
    assert preview["height_discrepancy_cm"] == pytest.approx(5.2, abs=0.05)
    # True BMI at 177.8 cm: 88.8 / (1.778^2) = 28.09 (overrides 29.8 at 172.6 cm)
    assert preview["adjusted_bmi"] == pytest.approx(28.09, abs=0.05)
    # Mifflin-St Jeor BMR at 88.8 kg, 177.8 cm, age 23, male = 1889 kcal
    assert preview["adjusted_bmr"] == 1889

    save_resp = client.post(
        "/api/scans/save",
        headers=headers,
        json={
            "scan_date": "2026-12-09",
            "scanned_height_cm": 172.6,
            "weight_kg": 88.8,
            "smm_kg": 33.2,
            "pbf_percent": 32.8,
            "scan_bmi": 29.8,
            "scan_bmr": 1656,
        },
    )
    assert save_resp.status_code == 201
    saved = save_resp.json()
    assert saved["height_discrepancy_detected"] is True
    assert saved["adjusted_bmi"] == pytest.approx(28.09, abs=0.05)

    history = client.get("/api/scans/history", headers=headers)
    assert history.status_code == 200
    rows = history.json()
    assert len(rows) == 1
    assert rows[0]["smm_kg"] == 33.2
    assert rows[0]["pbf_percent"] == 32.8
    assert rows[0]["height_discrepancy_detected"] is True


def test_voice_stt_graceful_fallback_and_bilingual_intents(phase2_client) -> None:
    client, headers, _, _ = phase2_client

    # STT returns speech_configured=False when AZURE_SPEECH_KEY is blank
    stt = client.post(
        "/api/voice/stt",
        headers=headers,
        data={"language": "te"},
    )
    assert stt.status_code == 200
    assert stt.json()["speech_configured"] is False

    # Spoken lbs workout intent -> pending_action + confirm-action
    workout_chat = client.post(
        "/api/voice/chat",
        headers=headers,
        json={"message": "V-Squat 3 sets of 10 with 90 lbs", "language": "en", "include_tts": False},
    )
    assert workout_chat.status_code == 200
    w_data = workout_chat.json()
    assert w_data["pending_action"]["action_type"] == "log_workout"
    assert w_data["pending_action"]["payload"]["machine_id"] == "hs_v_squat"
    assert w_data["pending_action"]["payload"]["input_unit"] == "lbs"

    confirm_w = client.post(
        "/api/voice/confirm-action",
        headers=headers,
        json={
            "action_type": "log_workout",
            "payload": w_data["pending_action"]["payload"],
        },
    )
    assert confirm_w.status_code == 200
    assert confirm_w.json()["record"]["total_working_sets"] == 3

    # Telugu meal intent -> pending_action + confirm-action
    telugu_chat = client.post(
        "/api/voice/chat",
        headers=headers,
        json={"message": "2 ఫుల్కాలు మరియు 150g చికెన్ బ్రెస్ట్", "language": "te", "include_tts": False},
    )
    assert telugu_chat.status_code == 200
    t_data = telugu_chat.json()
    assert t_data["language"] == "te"
    assert t_data["pending_action"]["action_type"] == "log_meal"
    food_ids = [it["food_id"] for it in t_data["pending_action"]["payload"]["items"]]
    assert "phulka_roti" in food_ids

    confirm_m = client.post(
        "/api/voice/confirm-action",
        headers=headers,
        json={
            "action_type": "log_meal",
            "payload": t_data["pending_action"]["payload"],
        },
    )
    assert confirm_m.status_code == 200
    assert confirm_m.json()["record"]["user_confirmed"] is True


@pytest.mark.parametrize(
    ("lang", "expected_fragment"),
    [
        ("en", "Daily AI limit reached (15 calls/day)"),
        ("te", "ఈరోజు AI పరిమితి (15 సార్లు)"),
        ("tenglish", "Today AI limit (15 calls) ayipoyindi"),
    ],
)
def test_voice_rate_limit_429_localized(tmp_path, lang: str, expected_fragment: str) -> None:
    cfg = Settings(
        ENV="test",
        JWT_DEV_SECRET="test-jwt-secret-key-for-unit-tests-only",
        LOCAL_DB_PATH=str(tmp_path / f"rl_{lang}.db"),
        MAX_DAILY_AI_CALLS=15,
        AZURE_OPENAI_ENDPOINT="",
        AZURE_OPENAI_API_KEY="",
        AZURE_SPEECH_KEY="",
    )
    app.dependency_overrides[get_settings] = lambda: cfg
    uid = f"rl-user-{lang}"
    token = create_dev_jwt(user_id=uid, email=f"{uid}@nutriva.local", settings=cfg)
    headers = {"Authorization": f"Bearer {token}"}

    try:
        with TestClient(app) as client:
            for i in range(15):
                ok = client.post(
                    "/api/voice/chat",
                    headers=headers,
                    json={"message": "How many calories remaining today?", "language": lang, "include_tts": False},
                )
                assert ok.status_code == 200, f"Call {i + 1} failed unexpectedly"

            blocked = client.post(
                "/api/voice/chat",
                headers=headers,
                json={"message": "One more question", "language": lang, "include_tts": False},
            )
            assert blocked.status_code == 429
            assert expected_fragment in blocked.json()["detail"]
    finally:
        app.dependency_overrides.clear()

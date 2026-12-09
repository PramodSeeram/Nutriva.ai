"""Identity and ownership scoping across users."""

from __future__ import annotations

from app.core.auth import create_dev_jwt


def _headers(user_id: str, settings) -> dict:
    return {"Authorization": f"Bearer {create_dev_jwt(user_id, f'{user_id}@nutriva.local', settings=settings)}"}


def test_session_ignores_client_supplied_user_id(api_client):
    res = api_client.post(
        "/api/auth/session",
        json={"invite_code": "NUTRIVA-FAMILY-2026", "email": "mom@family.local", "user_id": "victim-id"},
    )
    assert res.status_code == 200
    assert res.json()["user"]["id"] != "victim-id"


def test_session_logs_drop_foreign_or_preset_plan_ids(api_client, test_settings):
    owner, other = _headers("owner-user", test_settings), _headers("other-user", test_settings)
    days = {"mon": {"title": "Upper", "is_rest_day": False, "exercises": []}}
    plan_id = api_client.post("/api/workouts/plans", json={"name": "Mine", "days": days}, headers=owner).json()["plan"]["id"]

    base = {
        "machine_id": "dumbbell_press",
        "exercise_name": "Dumbbell Press",
        "input_unit": "kg",
        "sets": [{"set_number": 1, "set_type": "working", "entered_weight": 20, "entered_unit": "kg", "reps": 10}],
    }
    own = api_client.post("/api/workouts/sessions", json={**base, "plan_id": plan_id}, headers=owner)
    assert own.status_code == 201 and own.json()["session"]["plan_id"] == plan_id

    for foreign in (plan_id, "five_day_recomp_your_gym"):
        res = api_client.post("/api/workouts/sessions", json={**base, "plan_id": foreign}, headers=other)
        assert res.status_code == 201 and res.json()["session"]["plan_id"] is None


def test_plan_upsert_cannot_overwrite_another_users_plan(api_client, test_settings):
    owner, other = _headers("owner-user", test_settings), _headers("other-user", test_settings)
    days = {"mon": {"title": "Upper", "is_rest_day": False, "exercises": []}}
    plan_id = api_client.post("/api/workouts/plans", json={"name": "Mine", "days": days}, headers=owner).json()["plan"]["id"]

    hijack = api_client.put("/api/workouts/plans", json={"id": plan_id, "name": "Hijacked", "days": days}, headers=other)
    assert hijack.status_code == 200 and hijack.json()["plan"]["id"] != plan_id

    names = [p["name"] for p in api_client.get("/api/workouts/plans", headers=owner).json()["plans"]]
    assert names == ["Mine"]


def test_new_profile_requires_onboarding_until_plan_is_computed(api_client, test_settings):
    headers = _headers("fresh-user", test_settings)
    profile = api_client.get("/api/nutrition/profile", headers=headers).json()
    assert profile["onboarded_at"] is None
    assert profile["full_name"] == "" and profile["goal_date"] is None

    plan = api_client.post(
        "/api/nutrition/plan",
        json={"weight_kg": 62, "verified_height_cm": 158, "age": 55, "gender": "female", "goal_type": "wellness"},
        headers=headers,
    )
    assert plan.status_code == 200
    saved = api_client.get("/api/nutrition/profile", headers=headers).json()
    assert saved["onboarded_at"] and saved["current_weight_kg"] == 62

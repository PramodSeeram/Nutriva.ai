SCAN = {"scan_date": "2026-12-01", "weight_kg": 90.0, "smm_kg": 35.0, "pbf_percent": 30.0}


def _setup(api_client, auth_headers):
    resp = api_client.post(
        "/api/nutrition/plan",
        headers=auth_headers,
        json={"weight_kg": 90.0, "verified_height_cm": 175, "age": 30, "gender": "male", "goal_type": "recomp"},
    )
    assert resp.status_code == 200
    return resp.json()


def test_saving_a_scan_replans_from_lean_mass(api_client, auth_headers):
    _setup(api_client, auth_headers)
    saved = api_client.post("/api/scans/save", headers=auth_headers, json=SCAN)
    assert saved.status_code == 201, saved.text
    plan = saved.json()["plan"]
    assert plan["lean_mass_kg"] == 63.0
    assert plan["daily_protein_target_g"] == round(2.2 * 63.0)

    profile = api_client.get("/api/nutrition/profile", headers=auth_headers).json()
    assert profile["computed"]["bmr_method"] == "katch_mcardle_scan"
    meal_plan = api_client.get("/api/nutrition/meal-plan", headers=auth_headers).json()
    assert meal_plan["basis"]["lean_mass_kg"] == 63.0


def test_scan_keeps_calories_tuned_by_adaptive_tdee(api_client, auth_headers, repo):
    _setup(api_client, auth_headers)
    user_id = "test-user-1"  # subject of the auth_headers token
    repo.update_profile(user_id, {"daily_calorie_target": 2111})
    repo.update_coach_memory(user_id, {"last_calorie_adjustment_at": "2026-12-01"})
    plan = api_client.post("/api/scans/save", headers=auth_headers, json=SCAN).json()["plan"]
    assert plan["daily_calorie_target"] == 2111

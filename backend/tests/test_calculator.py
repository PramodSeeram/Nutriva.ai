"""Unit and router tests for deterministic nutrition math, IFCT seed data, and meal logging."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from app.services.calculator import (
    OIL_FAT_G_PER_TSP,
    OIL_KCAL_PER_TSP,
    apply_calorie_safety_bounds,
    calculate_meal_totals,
    compute_daily_targets,
    compute_mifflin_st_jeor_bmr,
    compute_rolling_weight_history,
    compute_true_bmi,
    load_indian_foods,
    match_foods_deterministic,
)

DATA_DIR = Path(__file__).resolve().parent.parent / "app" / "data"


def test_seed_indian_foods_integrity() -> None:
    foods = load_indian_foods()
    assert len(foods) >= 65
    ids = [f["id"] for f in foods]
    assert len(ids) == len(set(ids))

    by_id = {f["id"]: f for f in foods}
    for required_id in (
        "chicken_breast_raw",
        "chicken_breast_cooked",
        "whole_egg",
        "egg_white",
        "low_fat_paneer",
        "regular_paneer",
        "soya_chunks_dry",
        "low_fat_curd",
        "toned_milk",
        "whey_scoop",
        "white_rice_cooked",
        "brown_rice_cooked",
        "phulka_roti",
        "rolled_oats",
        "idli",
        "plain_dosa",
        "pesarattu",
        "upma",
        "pappu_toor_dal",
        "moong_dal_cooked",
        "ragi_sankati",
        "jowar_roti",
        "roasted_chana",
        "peanuts_roasted",
        "moong_sprouts",
        "banana",
        "apple",
        "guava",
        "cucumber_carrot_salad",
        "palak_kura",
        "bendakaya_fry",
        "sambar",
        "rasam",
        "chicken_tikka",
        "hyderabadi_chicken_biryani",
        "grilled_fish",
        "majjiga_buttermilk",
        "masala_chai_sweet",
        "filter_coffee",
        "avakaya_pickle",
        "papad_roasted",
        "cooking_oil_tsp",
        "ghee_tsp",
    ):
        assert required_id in by_id

    assert by_id["cooking_oil_tsp"]["calories"] == 45
    assert by_id["cooking_oil_tsp"]["fat_g"] == 5.0
    assert by_id["ghee_tsp"]["calories"] == 45
    assert by_id["ghee_tsp"]["fat_g"] == 5.0


def test_seed_gym_machines_and_splits_integrity() -> None:
    machines = json.loads((DATA_DIR / "gym_machines.json").read_text(encoding="utf-8"))
    splits = json.loads((DATA_DIR / "default_splits.json").read_text(encoding="utf-8"))

    by_id = {m["id"]: m for m in machines}
    assert len(machines) >= 20

    assert by_id["hs_iso_shoulder_press"]["start_weight_lbs"] == 10.0
    assert by_id["hs_iso_shoulder_press"]["load_mode"] == "per_side"
    assert by_id["hs_iso_high_row"]["start_weight_lbs"] == 2.0
    assert by_id["hs_v_squat"]["start_weight_lbs"] == 54.0
    assert by_id["hs_v_squat"]["start_weight_kg"] == 24.5
    assert by_id["hs_v_squat"]["axial_load"] is True
    assert by_id["hs_iso_leg_press"]["start_weight_lbs"] == 14.0
    assert by_id["hs_iso_leg_press"]["load_mode"] == "per_side"
    assert by_id["hs_seated_calf"]["start_weight_lbs"] == 60.0
    assert by_id["lf_assist_dip_chin"]["load_mode"] == "bodyweight_assist"
    assert by_id["lf_assist_dip_chin"]["qr_nfc"] is True

    split_names = {s["name"] for s in splits}
    assert "5-Day Recomp Split (Your Gym)" in split_names
    assert "Parents Daily Wellness Plan" in split_names

    for split in splits:
        for day_data in split["days"].values():
            for ex in day_data["exercises"]:
                assert ex["machine_id"] in by_id


def test_true_bmi_and_mifflin_st_jeor_use_verified_height() -> None:
    # 177.8 cm, 88.8 kg, age 23 male -> overrides any 172.6 cm machine reading
    bmi = compute_true_bmi(weight_kg=88.8, verified_height_cm=177.8)
    assert bmi == pytest.approx(28.09, abs=0.02)

    bmr_male = compute_mifflin_st_jeor_bmr(
        weight_kg=88.8,
        verified_height_cm=177.8,
        age=23,
        gender="male",
    )
    # 10*88.8 + 6.25*177.8 - 5*23 + 5 = 888 + 1111.25 - 115 + 5 = 1889.25 -> 1889
    assert bmr_male == 1889

    bmr_female = compute_mifflin_st_jeor_bmr(
        weight_kg=62.0,
        verified_height_cm=160.0,
        age=50,
        gender="female",
    )
    # 620 + 1000 - 250 - 161 = 1209
    assert bmr_female == 1209


def test_calorie_floors_and_max_deficit_cap() -> None:
    male_floor = apply_calorie_safety_bounds(
        raw_target_calories=950,
        tdee=2100,
        weight_kg=70.0,
        gender="male",
    )
    assert male_floor["calories"] >= 1500
    assert male_floor["floor_applied"] is True

    female_floor = apply_calorie_safety_bounds(
        raw_target_calories=850,
        tdee=1800,
        weight_kg=60.0,
        gender="female",
    )
    assert female_floor["calories"] >= 1200
    assert female_floor["floor_applied"] is True

    # Max 1% bodyweight/week deficit cap: <= 11 * weight_kg kcal/day
    # For 90 kg, max deficit = 990 kcal/day -> TDEE 2900 cannot drop below 1910
    capped = apply_calorie_safety_bounds(
        raw_target_calories=1550,
        tdee=2900,
        weight_kg=90.0,
        gender="male",
    )
    assert capped["calories"] == 1910
    assert capped["deficit_capped"] is True


def test_meal_macro_and_oil_math() -> None:
    assert OIL_KCAL_PER_TSP == 45.0
    assert OIL_FAT_G_PER_TSP == 5.0

    foods = {f["id"]: f for f in load_indian_foods()}
    items = [
        {**foods["idli"], "food_id": "idli", "quantity": 1.0},  # 146 kcal, 4.4P, 30C, 0.6F
        {**foods["sambar"], "food_id": "sambar", "quantity": 1.0},  # 96 kcal, 4.2P, 14.5C, 2.4F
    ]

    none_oil = calculate_meal_totals(items, oil_level="none")
    assert none_oil["oil_tsp"] == 0.0
    assert none_oil["total_calories"] == 242
    assert none_oil["total_fat_g"] == 3.0

    med_oil = calculate_meal_totals(items, oil_level="medium")
    # 1.5 tsp = 67.5 kcal, 7.5g fat -> 242 + 67.5 = 309.5 -> 310
    assert med_oil["oil_tsp"] == 1.5
    assert med_oil["oil_calories"] == 67.5
    assert med_oil["oil_fat_g"] == 7.5
    assert med_oil["total_calories"] == 310
    assert med_oil["total_fat_g"] == 10.5

    high_oil_scaled = calculate_meal_totals(items, oil_level="high", portion_multiplier=1.5)
    # Food 242 * 1.5 = 363 + 3 tsp (135 kcal) = 498
    assert high_oil_scaled["oil_tsp"] == 3.0
    assert high_oil_scaled["total_calories"] == 498


def test_deterministic_food_matcher() -> None:
    res = match_foods_deterministic("150g cooked chicken breast and 1 white rice")
    assert res["confidence"] == "high"
    ids = [i["food_id"] for i in res["items"]]
    assert "chicken_breast_cooked" in ids
    assert "white_rice_cooked" in ids
    chicken = next(i for i in res["items"] if i["food_id"] == "chicken_breast_cooked")
    assert chicken["quantity"] == 1.5


def test_rolling_7day_weight_average() -> None:
    rows = [
        {"metric_date": f"2026-12-0{d}", "morning_weight_kg": 90.0 - (d - 1) * 0.2}
        for d in range(1, 9)
    ]
    enriched = compute_rolling_weight_history(rows, window_days=7)
    assert len(enriched) == 8
    # Day 8 (Dec 8) averages Dec 2..Dec 8: weights 89.8, 89.6, 89.4, 89.2, 89.0, 88.8, 88.6 -> 89.2
    assert enriched[-1]["weight_7d_avg_kg"] == pytest.approx(89.2, abs=0.01)


def test_auth_nutrition_and_meals_router_flow(api_client) -> None:
    bad_invite = api_client.post("/api/auth/verify-invite", json={"invite_code": "WRONG-CODE"})
    assert bad_invite.status_code == 403

    ok_invite = api_client.post("/api/auth/verify-invite", json={"invite_code": "NUTRIVA-FAMILY-2026"})
    assert ok_invite.status_code == 200
    assert ok_invite.json()["valid"] is True

    sess = api_client.post(
        "/api/auth/session",
        json={
            "invite_code": "NUTRIVA-FAMILY-2026",
            "email": "pramod@family.local",
            "full_name": "Pramod",
        },
    )
    assert sess.status_code == 200
    token = sess.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    plan_resp = api_client.post(
        "/api/nutrition/plan",
        headers=headers,
        json={
            "weight_kg": 88.8,
            "verified_height_cm": 177.8,
            "age": 23,
            "gender": "male",
            "activity_level": "moderate",
            "goal_type": "recomp",
        },
    )
    assert plan_resp.status_code == 200
    plan_data = plan_resp.json()
    assert plan_data["bmr"] == 1889
    assert plan_data["daily_calorie_target"] >= 1500

    m1 = api_client.post(
        "/api/nutrition/daily-metrics",
        headers=headers,
        json={"morning_weight_kg": 88.8, "water_delta_liters": 0.5, "steps": 9200},
    )
    assert m1.status_code == 200
    assert m1.json()["metric"]["water_liters"] == 0.5

    foods_resp = api_client.get("/api/meals/foods?q=pesarattu", headers=headers)
    assert foods_resp.status_code == 200
    assert len(foods_resp.json()["foods"]) >= 1

    analyze_resp = api_client.post(
        "/api/meals/analyze",
        headers=headers,
        json={
            "description": "1 pesarattu, 1 sambar",
            "meal_slot": "breakfast",
            "oil_level": "medium",
        },
    )
    assert analyze_resp.status_code == 200
    analyzed = analyze_resp.json()
    assert analyzed["oil_tsp"] == 1.5
    assert analyzed["total_calories"] > 300

    confirm_resp = api_client.post(
        "/api/meals/confirm",
        headers=headers,
        json={
            "meal_slot": "breakfast",
            "items": analyzed["items"],
            "oil_level": "medium",
            "ai_confidence": "high",
        },
    )
    assert confirm_resp.status_code == 200
    assert confirm_resp.json()["meal"]["user_confirmed"] is True

    today_resp = api_client.get("/api/meals/today", headers=headers)
    assert today_resp.status_code == 200
    assert len(today_resp.json()["meals"]) == 1
    assert today_resp.json()["totals"]["calories"] == confirm_resp.json()["meal"]["total_calories"]

"""Unit and integration tests for deterministic medical guardrails."""

from __future__ import annotations

import json
from pathlib import Path

from app.services.calculator import compute_daily_targets, load_indian_foods
from app.services.guardrails import (
    UNIVERSAL_MEDICATION_RULE,
    apply_joint_pain_to_split,
    evaluate_meal_guardrails,
)

DATA_DIR = Path(__file__).resolve().parent.parent / "app" / "data"


def test_universal_medication_rule_present() -> None:
    text = UNIVERSAL_MEDICATION_RULE.lower()
    assert "never start, stop" in text
    assert "medications" in text
    assert "food" in text


def test_kidney_issue_guardrail_caps_protein_and_blocks_creatine(api_client, auth_headers) -> None:
    # 65 kg -> min(round(0.8 * 65), 80) = 52 g/day
    plan_65 = compute_daily_targets(
        weight_kg=65.0,
        verified_height_cm=168.0,
        age=55,
        gender="male",
        activity_level="light",
        goal_type="wellness",
        medical_flags={"kidney_issue": True},
    )
    assert plan_65["daily_protein_target_g"] <= 52
    assert plan_65["allow_creatine"] is False
    assert plan_65["doctor_clearance_required"] is True

    # 120 kg -> min(round(0.8 * 120), 80) = 80 g/day cap
    plan_120 = compute_daily_targets(
        weight_kg=120.0,
        verified_height_cm=178.0,
        age=45,
        gender="male",
        activity_level="moderate",
        goal_type="recomp",
        medical_flags={"kidney_issue": True},
    )
    assert plan_120["daily_protein_target_g"] <= 80
    assert plan_120["allow_creatine"] is False

    # Router blocks creatine_taken=True when kidney_issue=True
    api_client.put(
        "/api/nutrition/profile",
        headers=auth_headers,
        json={"medical_flags": {"kidney_issue": True}},
    )
    creatine_resp = api_client.post(
        "/api/nutrition/daily-metrics",
        headers=auth_headers,
        json={"creatine_taken": True},
    )
    assert creatine_resp.status_code == 400


def test_diabetes_guardrail_carbs_order_walk_and_sugary_drinks() -> None:
    plan = compute_daily_targets(
        weight_kg=75.0,
        verified_height_cm=170.0,
        age=52,
        gender="male",
        activity_level="light",
        goal_type="fat_loss",
        medical_flags={"diabetes": True},
    )
    assert plan["daily_carbs_target_g"] * 4 <= plan["daily_calorie_target"] * 0.35
    assert plan["eating_order"] == "salad -> protein -> carbs"
    assert plan["post_meal_walk_mins"] == 15

    foods = {f["id"]: f for f in load_indian_foods()}
    sugary_meal = [
        {**foods["idli"], "quantity": 1.0},
        {**foods["masala_chai_sweet"], "quantity": 1.0},
    ]
    eval_sugary = evaluate_meal_guardrails(sugary_meal, {"diabetes": True})
    assert len(eval_sugary["flagged_high_sugar"]) == 1
    assert eval_sugary["eating_order"] == "salad -> protein -> carbs"
    assert eval_sugary["post_meal_walk_mins"] == 15

    clean_meal = [
        {**foods["cucumber_carrot_salad"], "quantity": 1.0},
        {**foods["chai_unsweetened"], "quantity": 1.0},
    ]
    eval_clean = evaluate_meal_guardrails(clean_meal, {"diabetes": True})
    assert eval_clean["flagged_high_sugar"] == []


def test_high_bp_guardrail_flags_high_sodium_items() -> None:
    foods = {f["id"]: f for f in load_indian_foods()}
    salty_meal = [
        {**foods["white_rice_cooked"], "quantity": 1.0},
        {**foods["avakaya_pickle"], "quantity": 1.0},
        {**foods["papad_roasted"], "quantity": 1.0},
    ]
    eval_bp = evaluate_meal_guardrails(salty_meal, {"high_bp": True})
    assert len(eval_bp["flagged_high_sodium"]) == 2
    assert any("High BP alert" in w for w in eval_bp["warnings"])


def test_joint_pain_guardrail_filters_high_impact_and_axial_load() -> None:
    machines = json.loads((DATA_DIR / "gym_machines.json").read_text(encoding="utf-8"))
    splits = json.loads((DATA_DIR / "default_splits.json").read_text(encoding="utf-8"))
    machines_by_id = {m["id"]: m for m in machines}

    recomp = next(s for s in splits if s["id"] == "five_day_recomp_your_gym")
    filtered = apply_joint_pain_to_split(recomp, machines_by_id, joint_pain=True)

    assert filtered["joint_pain_filtered"] is True
    assert len(filtered["joint_pain_swaps"]) > 0

    for day_data in filtered["days"].values():
        for ex in day_data["exercises"]:
            machine = machines_by_id[ex["machine_id"]]
            assert machine["high_impact"] is False
            assert machine["axial_load"] is False

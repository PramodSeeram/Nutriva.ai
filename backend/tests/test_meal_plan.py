from app.services.calculator import compute_daily_targets
from app.services.meal_plan import build_meal_plan, food_diet


def _plan(diet, allow=True, calories=2200, protein=150):
    return build_meal_plan(diet, calories, protein, 230, 65, 80.0, allow)


def test_plan_lands_near_calorie_target_for_every_diet():
    for diet in ("veg", "eggetarian", "non_veg"):
        plan = _plan(diet)
        assert abs(plan["totals"]["calories"] - 2200) <= 2200 * 0.12, (diet, plan["totals"])


def test_plan_respects_diet_type():
    ids = lambda p: {i["food_id"] for s in p["slots"] for i in s["items"]}
    assert all(food_diet(f) == "veg" for f in ids(_plan("veg")))
    assert all(food_diet(f) != "non_veg" for f in ids(_plan("eggetarian")))
    assert any(food_diet(f) == "non_veg" for f in ids(_plan("non_veg")))


def test_whey_fills_protein_gap_and_is_off_when_supplements_blocked():
    assert _plan("veg", protein=190)["supplements"]["whey"]["scoops"] >= 1
    blocked = _plan("veg", allow=False, protein=190)
    assert blocked["supplements"]["whey"]["scoops"] == 0
    assert all(i["food_id"] != "whey_scoop" for s in blocked["slots"] for i in s["items"])


def test_body_scan_uses_lean_mass():
    base = dict(weight_kg=90, verified_height_cm=175, age=30, gender="male", goal_type="recomp")
    plain = compute_daily_targets(**base)
    scanned = compute_daily_targets(**base, body_fat_percent=30.0)
    assert scanned["bmr_method"] == "katch_mcardle_scan"
    assert scanned["lean_mass_kg"] == 63.0
    assert scanned["bmr"] == round(370 + 21.6 * 63.0)
    # 30% body fat: protein from lean mass is lower than from total weight.
    assert scanned["daily_protein_target_g"] < plain["daily_protein_target_g"]

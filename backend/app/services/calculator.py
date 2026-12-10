"""Deterministic clinical nutrition, BMR/BMI, IFCT food matching, and meal macro math."""

from __future__ import annotations

import json
import math
import re
from datetime import date, timedelta
from functools import lru_cache
from pathlib import Path
from typing import Any, Dict, List, Optional

from app.services.guardrails import apply_nutrition_guardrails, normalize_medical_flags

DATA_DIR = Path(__file__).resolve().parent.parent / "data"

ACTIVITY_MULTIPLIERS: Dict[str, float] = {
    "sedentary": 1.2,
    "light": 1.375,
    "moderate": 1.55,
    "active": 1.725,
    "very_active": 1.9,
}

OIL_LEVEL_TSP: Dict[str, float] = {
    "none": 0.0,
    "low": 0.5,
    "medium": 1.5,
    "high": 3.0,
}

OIL_KCAL_PER_TSP = 45.0
OIL_FAT_G_PER_TSP = 5.0

CALORIE_FLOOR_MALE = 1500
CALORIE_FLOOR_FEMALE = 1200
MAX_DEFICIT_KCAL_PER_KG = 11.0  # 1% bodyweight/week = 0.01 * kg * 7700 / 7 = 11 * kg kcal/day


@lru_cache(maxsize=1)
def load_indian_foods() -> List[Dict[str, Any]]:
    """Load verified NIN/IFCT Indian food database from JSON."""
    path = DATA_DIR / "indian_foods.json"
    with path.open("r", encoding="utf-8") as f:
        return json.load(f)


def get_indian_foods_by_id() -> Dict[str, Dict[str, Any]]:
    """Return mapping of food_id -> food record."""
    return {item["id"]: item for item in load_indian_foods()}


def search_indian_foods(query: str = "", limit: int = 30) -> List[Dict[str, Any]]:
    """Search NIN/IFCT foods by English/Telugu name, id, or aliases."""
    foods = load_indian_foods()
    q = query.strip().lower()
    if not q:
        return foods[:limit]

    scored: List[tuple[int, Dict[str, Any]]] = []
    for food in foods:
        name_en = str(food.get("name_en", "")).lower()
        name_te = str(food.get("name_te", "")).lower()
        fid = str(food.get("id", "")).lower()
        aliases = [str(a).lower() for a in food.get("aliases", [])]

        score = 0
        if q == fid or q == name_en or q in aliases:
            score = 100
        elif name_en.startswith(q) or any(a.startswith(q) for a in aliases):
            score = 80
        elif q in name_en or q in name_te or any(q in a for a in aliases):
            score = 60

        if score > 0:
            scored.append((score, food))

    scored.sort(key=lambda pair: (-pair[0], pair[1]["name_en"]))
    return [item for _, item in scored[:limit]]


def compute_true_bmi(weight_kg: float, verified_height_cm: float) -> float:
    """Compute BMI strictly using user's verified height in cm (overriding scanned height)."""
    if weight_kg <= 0:
        raise ValueError("weight_kg must be positive")
    if verified_height_cm <= 0:
        raise ValueError("verified_height_cm must be positive")
    height_m = verified_height_cm / 100.0
    return round(weight_kg / (height_m * height_m), 2)


def compute_mifflin_st_jeor_bmr(
    weight_kg: float,
    verified_height_cm: float,
    age: int,
    gender: str = "male",
) -> int:
    """Compute Mifflin-St Jeor BMR using verified_height_cm (never scanned height)."""
    if weight_kg <= 0:
        raise ValueError("weight_kg must be positive")
    if verified_height_cm <= 0:
        raise ValueError("verified_height_cm must be positive")
    if age <= 0:
        raise ValueError("age must be positive")

    g = (gender or "male").strip().lower()
    if g == "female":
        s = -161.0
    elif g == "male":
        s = 5.0
    else:
        s = -78.0

    bmr = (10.0 * weight_kg) + (6.25 * verified_height_cm) - (5.0 * age) + s
    return int(round(bmr))


def compute_tdee(bmr: float, activity_level: str = "moderate") -> int:
    """Multiply BMR by validated PAL activity factor."""
    mult = ACTIVITY_MULTIPLIERS.get((activity_level or "moderate").strip().lower(), 1.55)
    return int(round(bmr * mult))


def get_calorie_floor(gender: str = "male") -> int:
    """Return clinical minimum calorie floor (>= 1500 male, >= 1200 female)."""
    return CALORIE_FLOOR_FEMALE if (gender or "").strip().lower() == "female" else CALORIE_FLOOR_MALE


def apply_calorie_safety_bounds(
    raw_target_calories: float,
    tdee: float,
    weight_kg: float,
    gender: str = "male",
) -> Dict[str, Any]:
    """Enforce clinical calorie floor and <= 1% bodyweight/week max deficit cap."""
    clinical_floor = get_calorie_floor(gender)
    max_safe_deficit = int(math.floor(MAX_DEFICIT_KCAL_PER_KG * weight_kg))
    deficit_cap_floor = int(math.ceil(tdee - max_safe_deficit))
    effective_min = max(clinical_floor, deficit_cap_floor)

    target = int(round(raw_target_calories))
    floor_applied = False
    deficit_capped = False

    if target < clinical_floor:
        target = clinical_floor
        floor_applied = True
    if target < deficit_cap_floor:
        target = deficit_cap_floor
        deficit_capped = True
    if target < effective_min:
        target = effective_min

    return {
        "calories": target,
        "clinical_floor": clinical_floor,
        "max_safe_deficit_kcal": max_safe_deficit,
        "floor_applied": floor_applied,
        "deficit_capped": deficit_capped,
    }


def compute_daily_targets(
    weight_kg: float,
    verified_height_cm: float,
    age: int,
    gender: str = "male",
    activity_level: str = "moderate",
    goal_type: str = "recomp",
    target_weight_kg: Optional[float] = None,
    goal_date: Optional[str] = None,
    medical_flags: Optional[Dict[str, Any]] = None,
    custom_calorie_override: Optional[int] = None,
    body_fat_percent: Optional[float] = None,
) -> Dict[str, Any]:
    """Compute deterministic BMI, BMR, TDEE, safe calorie target, and guarded macros.

    With a body-composition scan (body_fat_percent), BMR uses Katch-McArdle on lean
    mass and protein is set per kg of lean mass, which suits high or low body fat
    far better than formulas built on total weight.
    """
    true_bmi = compute_true_bmi(weight_kg, verified_height_cm)
    lean_mass_kg: Optional[float] = None
    if body_fat_percent is not None and 3.0 <= body_fat_percent <= 60.0:
        lean_mass_kg = round(weight_kg * (1.0 - body_fat_percent / 100.0), 1)
        bmr = int(round(370.0 + 21.6 * lean_mass_kg))
    else:
        bmr = compute_mifflin_st_jeor_bmr(weight_kg, verified_height_cm, age, gender)
    tdee = compute_tdee(bmr, activity_level)

    goal = (goal_type or "recomp").strip().lower()
    flags = normalize_medical_flags(medical_flags)

    if custom_calorie_override is not None:
        raw_calories = float(custom_calorie_override)
    elif goal in ("fat_loss", "lose_weight", "cut"):
        desired_deficit = 500.0
        if target_weight_kg is not None and target_weight_kg < weight_kg and goal_date:
            try:
                days = max(14, (date.fromisoformat(goal_date) - date.today()).days)
                weekly_loss_kg = (weight_kg - target_weight_kg) / (days / 7.0)
                desired_deficit = min(650.0, max(250.0, weekly_loss_kg * 1100.0))
            except ValueError:
                pass
        raw_calories = tdee - desired_deficit
    elif goal == "recomp":
        raw_calories = tdee - 300.0
    elif goal in ("muscle_gain", "bulk", "gain"):
        raw_calories = tdee + 250.0
    else:
        # maintenance / wellness
        raw_calories = float(tdee)

    bounds = apply_calorie_safety_bounds(raw_calories, tdee, weight_kg, gender)
    safe_calories = bounds["calories"]

    # Protein target based on goal and body weight before kidney cap
    ref_weight = weight_kg
    if target_weight_kg and target_weight_kg > 0 and goal in ("fat_loss", "recomp", "lose_weight"):
        ref_weight = max(min(weight_kg, target_weight_kg * 1.1), weight_kg * 0.85)

    training_goal = goal in ("recomp", "fat_loss", "lose_weight", "muscle_gain", "bulk", "gain")
    if lean_mass_kg is not None:
        base_protein_g = int(round((2.2 if training_goal else 1.6) * lean_mass_kg))
    elif training_goal:
        base_protein_g = int(round(1.8 * ref_weight))
    else:
        base_protein_g = int(round(1.25 * ref_weight))

    # Reasonable baseline fat (~0.75 g/kg, minimum 45g or 22% kcal) and remaining carbs
    base_fat_g = max(45, int(round((safe_calories * 0.27) / 9.0)))
    base_carbs_g = max(80, int(round((safe_calories - base_protein_g * 4 - base_fat_g * 9) / 4.0)))

    guarded = apply_nutrition_guardrails(
        weight_kg=weight_kg,
        daily_calorie_target=safe_calories,
        protein_g=base_protein_g,
        carbs_g=base_carbs_g,
        fat_g=base_fat_g,
        medical_flags=flags,
    )

    daily_steps_target = 7000 if goal == "wellness" or flags["joint_pain"] else 9000

    return {
        "true_bmi": true_bmi,
        "bmr": bmr,
        "tdee": tdee,
        "daily_steps_target": daily_steps_target,
        "bmr_method": "katch_mcardle_scan" if lean_mass_kg is not None else "mifflin_st_jeor",
        "lean_mass_kg": lean_mass_kg,
        "body_fat_percent": body_fat_percent if lean_mass_kg is not None else None,
        "safety_bounds": bounds,
        **guarded,
    }


def oil_level_to_tsp(oil_level: str = "low", custom_oil_tsp: Optional[float] = None) -> float:
    """Resolve oil level preset or explicit tsp count (none=0, low=0.5, medium=1.5, high=3.0)."""
    if custom_oil_tsp is not None:
        return max(0.0, round(float(custom_oil_tsp), 2))
    key = (oil_level or "low").strip().lower()
    return OIL_LEVEL_TSP.get(key, 0.5)


def calculate_meal_totals(
    items: List[Dict[str, Any]],
    oil_level: str = "low",
    oil_tsp: Optional[float] = None,
    portion_multiplier: float = 1.0,
) -> Dict[str, Any]:
    """Deterministically sum food item macros scaled by quantity/portion plus exact oil math."""
    mult = max(0.1, float(portion_multiplier or 1.0))
    resolved_oil_tsp = oil_level_to_tsp(oil_level, oil_tsp)
    oil_calories = resolved_oil_tsp * OIL_KCAL_PER_TSP
    oil_fat_g = resolved_oil_tsp * OIL_FAT_G_PER_TSP

    item_calories = 0.0
    total_protein = 0.0
    total_carbs = 0.0
    item_fat = 0.0
    total_fiber = 0.0
    total_sodium = 0.0

    normalized_items: List[Dict[str, Any]] = []
    for item in items:
        qty = float(item.get("quantity", 1.0) or 1.0) * mult
        cal = float(item.get("calories", 0.0) or 0.0) * qty
        pro = float(item.get("protein_g", 0.0) or 0.0) * qty
        carb = float(item.get("carbs_g", 0.0) or 0.0) * qty
        fat = float(item.get("fat_g", 0.0) or 0.0) * qty
        fib = float(item.get("fiber_g", 0.0) or 0.0) * qty
        sod = float(item.get("sodium_mg", 0.0) or 0.0) * qty

        item_calories += cal
        total_protein += pro
        total_carbs += carb
        item_fat += fat
        total_fiber += fib
        total_sodium += sod

        normalized_items.append(
            {
                **item,
                "quantity": round(qty, 2),
                "calories": round(cal, 1),
                "protein_g": round(pro, 1),
                "carbs_g": round(carb, 1),
                "fat_g": round(fat, 1),
                "fiber_g": round(fib, 1),
                "sodium_mg": round(sod, 1),
            }
        )

    total_calories = int(round(item_calories + oil_calories))
    total_fat = round(item_fat + oil_fat_g, 1)

    return {
        "items": normalized_items,
        "oil_level": (oil_level or "low").strip().lower(),
        "oil_tsp": resolved_oil_tsp,
        "oil_calories": round(oil_calories, 1),
        "oil_fat_g": round(oil_fat_g, 1),
        "total_calories": total_calories,
        "total_protein_g": round(total_protein, 1),
        "total_carbs_g": round(total_carbs, 1),
        "total_fat_g": total_fat,
        "total_fiber_g": round(total_fiber, 1),
        "total_sodium_mg": round(total_sodium, 1),
    }


def compute_rolling_weight_history(
    metrics: List[Dict[str, Any]],
    window_days: int = 7,
) -> List[Dict[str, Any]]:
    """Sort metrics ascending by date and attach dynamic Python 7-day rolling weight average."""
    sorted_rows = sorted(metrics, key=lambda r: str(r.get("metric_date", "")))
    weight_points: List[tuple[date, float]] = []
    enriched: List[Dict[str, Any]] = []

    for row in sorted_rows:
        item = dict(row)
        raw_date = str(item.get("metric_date", ""))
        w = item.get("morning_weight_kg")
        avg_val: Optional[float] = None
        try:
            d = date.fromisoformat(raw_date)
            if w is not None:
                weight_points.append((d, float(w)))
            cutoff = d - timedelta(days=window_days - 1)
            window_vals = [val for pt_date, val in weight_points if cutoff <= pt_date <= d]
            if window_vals:
                avg_val = round(sum(window_vals) / len(window_vals), 2)
        except ValueError:
            pass
        item["weight_7d_avg_kg"] = avg_val
        enriched.append(item)

    return enriched


def match_foods_deterministic(
    text_query: str,
    foods: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """Deterministically match a meal description against NIN/IFCT food entries."""
    catalog = foods if foods is not None else load_indian_foods()
    cleaned = (text_query or "").strip()
    if not cleaned:
        return {
            "items": [],
            "confidence": "low",
            "clarifying_question": "Please describe what you ate (e.g., 2 idlis with sambar, or 150g cooked chicken breast and 1 cup rice).",
        }

    segments = [seg.strip() for seg in re.split(r"[,;\n]+|\band\b", cleaned, flags=re.IGNORECASE) if seg.strip()]
    matched_items: List[Dict[str, Any]] = []
    unmatched_segments: List[str] = []

    for seg in segments:
        seg_lower = seg.lower()
        # Extract optional gram specification like "150g" or "150 g"
        gram_match = re.search(r"(\d+(?:\.\d+)?)\s*(?:g|grams|gm|ml)\b", seg_lower)
        count_match = re.match(r"^\s*(\d+(?:\.\d+)?)\b", seg_lower)

        best_food: Optional[Dict[str, Any]] = None
        best_score = 0

        for food in catalog:
            candidates = [str(food.get("name_en", "")).lower(), str(food.get("id", "")).replace("_", " ").lower()]
            candidates.extend(str(a).lower() for a in food.get("aliases", []))

            for cand in candidates:
                if not cand:
                    continue
                if cand in seg_lower:
                    score = len(cand) + 20
                    if score > best_score:
                        best_score = score
                        best_food = food

        if best_food is None:
            # Token overlap fallback
            seg_tokens = set(re.findall(r"[a-z]+", seg_lower)) - {"cup", "cups", "bowl", "bowls", "plate", "piece", "pieces", "with", "of"}
            for food in catalog:
                text_blob = " ".join(
                    [str(food.get("name_en", ""))] + [str(a) for a in food.get("aliases", [])]
                ).lower()
                food_tokens = set(re.findall(r"[a-z]+", text_blob))
                overlap = len(seg_tokens & food_tokens)
                if overlap > 0 and overlap * 10 > best_score:
                    best_score = overlap * 10
                    best_food = food

        if best_food is not None:
            serving_g = float(best_food.get("serving_g") or 100.0)
            if gram_match and serving_g > 0:
                qty = round(float(gram_match.group(1)) / serving_g, 2)
            elif count_match:
                raw_qty = float(count_match.group(1))
                # Handle "2 idli" when serving_label is "2 medium idlis (100 g)"
                label_lower = str(best_food.get("serving_label", "")).lower()
                base_count_match = re.match(r"^\s*(\d+(?:\.\d+)?)\b", label_lower)
                if base_count_match and float(base_count_match.group(1)) > 1:
                    qty = round(raw_qty / float(base_count_match.group(1)), 2)
                else:
                    qty = round(raw_qty, 2)
            else:
                qty = 1.0

            matched_items.append(
                {
                    "food_id": best_food["id"],
                    "name_en": best_food["name_en"],
                    "name_te": best_food["name_te"],
                    "serving_label": best_food["serving_label"],
                    "quantity": max(0.25, qty),
                    "calories": best_food["calories"],
                    "protein_g": best_food["protein_g"],
                    "carbs_g": best_food["carbs_g"],
                    "fat_g": best_food["fat_g"],
                    "fiber_g": best_food["fiber_g"],
                    "sodium_mg": best_food["sodium_mg"],
                    "high_sodium": best_food.get("high_sodium", False),
                    "high_sugar": best_food.get("high_sugar", False),
                }
            )
        else:
            unmatched_segments.append(seg)

    if not matched_items:
        return {
            "items": [],
            "confidence": "low",
            "clarifying_question": f"Could not confidently identify '{cleaned}'. Please name the dish or pick from the IFCT Indian food list.",
        }

    confidence = "medium" if unmatched_segments else "high"
    clarifying = (
        f"Matched known dishes; please confirm or add items for: {', '.join(unmatched_segments)}."
        if unmatched_segments
        else None
    )
    return {
        "items": matched_items,
        "confidence": confidence,
        "clarifying_question": clarifying,
    }

"""Deterministic medical guardrails for clinical nutrition, meals, and workouts."""

from __future__ import annotations

import copy
import math
from typing import Any, Dict, List, Optional

UNIVERSAL_MEDICATION_RULE = (
    "CLINICAL SAFETY RULE: Provide guidance on food, daily habits, hydration, sleep, "
    "and safe movement only. Never start, stop, prescribe, or alter any prescribed "
    "medications or dosages. Always advise consulting a qualified physician before "
    "making medical changes."
)

HIGH_SODIUM_KEYWORDS = (
    "pickle",
    "avakaya",
    "papad",
    "appadam",
    "pachadi",
    "gravy",
    "masala",
    "biryani",
    "noodles",
    "maggi",
    "samosa",
)

SUGARY_DRINK_KEYWORDS = (
    "chai",
    "tea",
    "coffee",
    "lassi",
    "soda",
    "cola",
    "coke",
    "pepsi",
    "juice",
    "sweet",
    "jamun",
)


def normalize_medical_flags(flags: Optional[Dict[str, Any]]) -> Dict[str, bool]:
    """Normalize medical flags dictionary with safe boolean defaults."""
    raw = flags or {}
    return {
        "diabetes": bool(raw.get("diabetes", False)),
        "high_bp": bool(raw.get("high_bp", False)),
        "thyroid": bool(raw.get("thyroid", False)),
        "kidney_issue": bool(raw.get("kidney_issue", False)),
        "joint_pain": bool(raw.get("joint_pain", False)),
    }


def apply_nutrition_guardrails(
    weight_kg: float,
    daily_calorie_target: int,
    protein_g: int,
    carbs_g: int,
    fat_g: int,
    medical_flags: Optional[Dict[str, Any]],
) -> Dict[str, Any]:
    """Apply deterministic clinical guardrails to daily macro targets and directives."""
    flags = normalize_medical_flags(medical_flags)
    warnings: List[str] = []
    directives: List[str] = []

    allow_creatine = True
    doctor_clearance_required = False
    eating_order: Optional[str] = None
    post_meal_walk_mins = 0

    adj_protein = max(0, int(protein_g))
    adj_carbs = max(0, int(carbs_g))
    adj_fat = max(0, int(fat_g))

    if flags["kidney_issue"]:
        protein_cap = min(round(0.8 * weight_kg), 80)
        if adj_protein > protein_cap:
            adj_protein = protein_cap
        allow_creatine = False
        doctor_clearance_required = True
        warnings.append(
            f"Kidney guardrail active: protein strictly capped at {protein_cap} g/day "
            "and creatine supplementation disabled."
        )
        directives.append(
            "Doctor clearance required before high-protein diets or supplements."
        )

    if flags["diabetes"]:
        max_carb_kcal = daily_calorie_target * 0.35
        max_carbs_g = int(math.floor(max_carb_kcal / 4.0))
        if adj_carbs > max_carbs_g:
            adj_carbs = max_carbs_g
        eating_order = "salad -> protein -> carbs"
        post_meal_walk_mins = 15
        warnings.append(
            f"Diabetes guardrail active: carbs shifted <= 35% kcal ({max_carbs_g} g/day); "
            "sugary drinks flagged."
        )
        directives.append("Follow fiber-first order: salad -> protein -> carbs.")
        directives.append("Take a 15-minute post-meal walk after main meals.")

    if flags["high_bp"]:
        warnings.append(
            "High BP guardrail active: high-sodium items (>= 400 mg sodium, pickles, papad, "
            "and heavy restaurant gravies) are flagged."
        )
        directives.append(
            "Maintain steady hydration balance across the day and avoid added table salt."
        )

    if flags["thyroid"]:
        directives.append(
            "Maintain consistent meal timing, selenium/iodine-rich whole foods, and steady sleep."
        )

    if flags["joint_pain"]:
        directives.append(
            "Joint protection active: high-impact cardio and axial-load squats are swapped to low-impact alternatives."
        )

    # Rebalance fat to preserve total calorie target without violating protein/carb caps.
    remaining_kcal = daily_calorie_target - (adj_protein * 4 + adj_carbs * 4)
    if remaining_kcal < 200:
        # Preserve protein & carb ceilings, adjust carbs only if needed when kidney cap didn't conflict.
        min_fat_g = max(30, round(0.5 * weight_kg))
        adj_fat = min_fat_g
        if not flags["diabetes"]:
            adj_carbs = max(60, int(round((daily_calorie_target - adj_protein * 4 - adj_fat * 9) / 4.0)))
        else:
            max_carbs_g = int(math.floor((daily_calorie_target * 0.35) / 4.0))
            adj_carbs = min(max_carbs_g, max(50, int(round((daily_calorie_target - adj_protein * 4 - adj_fat * 9) / 4.0))))
    else:
        adj_fat = max(25, int(round(remaining_kcal / 9.0)))

    return {
        "daily_calorie_target": int(daily_calorie_target),
        "daily_protein_target_g": int(adj_protein),
        "daily_carbs_target_g": int(adj_carbs),
        "daily_fat_target_g": int(adj_fat),
        "allow_creatine": allow_creatine,
        "doctor_clearance_required": doctor_clearance_required,
        "eating_order": eating_order,
        "post_meal_walk_mins": post_meal_walk_mins,
        "warnings": warnings,
        "directives": directives,
        "medication_rule": UNIVERSAL_MEDICATION_RULE,
    }


def _item_is_high_sodium(item: Dict[str, Any]) -> bool:
    if bool(item.get("high_sodium", False)):
        return True
    sodium_mg = float(item.get("sodium_mg") or 0.0)
    if sodium_mg >= 400.0:
        return True
    name_blob = f"{item.get('name_en', '')} {item.get('name', '')} {item.get('id', '')}".lower()
    if any(kw in name_blob for kw in ("pickle", "avakaya", "papad", "appadam", "restaurant", "gravy", "butter masala")):
        return True
    return False


def _item_is_sugary_drink_or_sweet(item: Dict[str, Any]) -> bool:
    if bool(item.get("high_sugar", False)):
        return True
    category = str(item.get("category", "")).lower()
    name_blob = f"{item.get('name_en', '')} {item.get('name', '')} {item.get('id', '')}".lower()
    if "unsweetened" in name_blob or "no added sugar" in name_blob or "sugar free" in name_blob:
        return False
    if category == "beverage" and any(kw in name_blob for kw in SUGARY_DRINK_KEYWORDS):
        return True
    if any(kw in name_blob for kw in ("sweet lassi", "soft drink", "cola", "coke", "pepsi", "fruit juice", "gulab jamun", "masala chai")):
        return True
    return False


def evaluate_meal_guardrails(
    items: List[Dict[str, Any]],
    medical_flags: Optional[Dict[str, Any]],
    total_sodium_mg: Optional[float] = None,
) -> Dict[str, Any]:
    """Evaluate clinical flags on a meal analysis or logged meal."""
    flags = normalize_medical_flags(medical_flags)
    warnings: List[str] = []
    flagged_high_sodium: List[str] = []
    flagged_high_sugar: List[str] = []

    computed_sodium = total_sodium_mg
    if computed_sodium is None:
        computed_sodium = sum(
            float(it.get("sodium_mg") or 0.0) * float(it.get("quantity", 1.0) or 1.0)
            for it in items
        )

    for item in items:
        label = str(item.get("name_en") or item.get("name") or item.get("food_id") or "Item")
        if _item_is_high_sodium(item):
            flagged_high_sodium.append(label)
        if _item_is_sugary_drink_or_sweet(item):
            flagged_high_sugar.append(label)

    if flags["high_bp"]:
        if flagged_high_sodium:
            warnings.append(
                f"High BP alert: high-sodium item(s) detected ({', '.join(flagged_high_sodium)}). "
                "Pair with water and avoid extra pickle/papad."
            )
        elif computed_sodium >= 400:
            warnings.append(
                f"High BP alert: meal sodium ({round(computed_sodium)} mg) >= 400 mg. "
                "Balance hydration across the rest of the day."
            )

    eating_order: Optional[str] = None
    post_meal_walk_mins = 0
    if flags["diabetes"]:
        eating_order = "salad -> protein -> carbs"
        post_meal_walk_mins = 15
        if flagged_high_sugar:
            warnings.append(
                f"Diabetes alert: sugary drink/sweet detected ({', '.join(flagged_high_sugar)}). "
                "Swap to unsweetened majjiga, water, or sugar-free chai."
            )
        warnings.append(
            "Glucose control tip: eat in order salad -> protein -> carbs, followed by a 15-min walk."
        )

    if flags["kidney_issue"]:
        total_protein = sum(
            float(it.get("protein_g") or 0.0) * float(it.get("quantity", 1.0) or 1.0)
            for it in items
        )
        if total_protein >= 35:
            warnings.append(
                f"Kidney note: this meal provides {round(total_protein, 1)} g protein — track against your daily medical cap."
            )

    return {
        "warnings": warnings,
        "flagged_high_sodium": flagged_high_sodium,
        "flagged_high_sugar": flagged_high_sugar,
        "total_sodium_mg": round(computed_sodium, 1),
        "eating_order": eating_order,
        "post_meal_walk_mins": post_meal_walk_mins,
        "medication_rule": UNIVERSAL_MEDICATION_RULE,
    }


def is_joint_unsafe_machine(machine: Dict[str, Any]) -> bool:
    """Return True if a machine involves high impact or axial spinal/knee loading."""
    return bool(machine.get("high_impact", False) or machine.get("axial_load", False))


def filter_workout_exercises_for_joint_pain(
    exercises: List[Dict[str, Any]],
    machines_by_id: Dict[str, Dict[str, Any]],
) -> Dict[str, Any]:
    """Filter or swap high-impact and axial-load exercises when joint_pain=True."""
    filtered: List[Dict[str, Any]] = []
    swaps: List[Dict[str, str]] = []
    seen_ids: set[str] = set()

    for ex in exercises:
        machine_id = str(ex.get("machine_id", ""))
        machine = machines_by_id.get(machine_id)
        if machine is None or not is_joint_unsafe_machine(machine):
            filtered.append(copy.deepcopy(ex))
            seen_ids.add(machine_id)
            continue

        alt_id = machine.get("joint_pain_alternative_id")
        alt_machine = machines_by_id.get(str(alt_id)) if alt_id else None
        if alt_machine and not is_joint_unsafe_machine(alt_machine):
            swaps.append(
                {
                    "from_machine_id": machine_id,
                    "from_name": str(ex.get("exercise_name") or machine.get("name") or machine_id),
                    "to_machine_id": alt_machine["id"],
                    "to_name": alt_machine["name"],
                    "reason": "high_impact" if machine.get("high_impact") else "axial_load",
                }
            )
            if alt_machine["id"] not in seen_ids:
                swapped = copy.deepcopy(ex)
                swapped["machine_id"] = alt_machine["id"]
                swapped["exercise_name"] = alt_machine["name"]
                swapped["default_unit"] = alt_machine.get("default_unit", swapped.get("default_unit", "kg"))
                swapped["load_mode"] = alt_machine.get("load_mode", swapped.get("load_mode", "total_added"))
                swapped["joint_pain_swapped_from"] = machine_id
                filtered.append(swapped)
                seen_ids.add(alt_machine["id"])
        else:
            swaps.append(
                {
                    "from_machine_id": machine_id,
                    "from_name": str(ex.get("exercise_name") or machine.get("name") or machine_id),
                    "to_machine_id": "removed",
                    "to_name": "Removed (no safe substitute)",
                    "reason": "high_impact" if machine.get("high_impact") else "axial_load",
                }
            )

    return {"exercises": filtered, "swaps": swaps}


def apply_joint_pain_to_split(
    split_plan: Dict[str, Any],
    machines_by_id: Dict[str, Dict[str, Any]],
    joint_pain: bool = True,
) -> Dict[str, Any]:
    """Return a copy of a workout split with joint-pain swaps applied if active."""
    plan = copy.deepcopy(split_plan)
    all_swaps: List[Dict[str, str]] = []
    if not joint_pain:
        plan["joint_pain_filtered"] = False
        plan["joint_pain_swaps"] = []
        return plan

    days = plan.get("days", {})
    for day_key, day_data in days.items():
        if not isinstance(day_data, dict):
            continue
        res = filter_workout_exercises_for_joint_pain(
            day_data.get("exercises", []),
            machines_by_id,
        )
        day_data["exercises"] = res["exercises"]
        for sw in res["swaps"]:
            all_swaps.append({"day": day_key, **sw})

    plan["joint_pain_filtered"] = True
    plan["joint_pain_swaps"] = all_swaps
    return plan

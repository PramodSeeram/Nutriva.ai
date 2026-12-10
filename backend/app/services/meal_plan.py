"""Deterministic one-day Indian meal plan sized to the user's calorie and protein targets."""

from __future__ import annotations

import math
from typing import Any, Dict, List, Optional, Tuple

from app.services.calculator import get_indian_foods_by_id

NON_VEG_MARKERS = ("chicken", "fish", "prawn", "mutton", "biryani")
WHEY_ID = "whey_scoop"


def food_diet(food_id: str) -> str:
    """'non_veg', 'egg' or 'veg' for a catalog food id."""
    if any(m in food_id for m in NON_VEG_MARKERS):
        return "non_veg"
    if "egg" in food_id:
        return "egg"
    return "veg"


def allowed_for_diet(food_id: str, diet_type: str) -> bool:
    kind = food_diet(food_id)
    if diet_type == "non_veg":
        return True
    if diet_type == "eggetarian":
        return kind != "non_veg"
    return kind == "veg"


# Per slot: share of the day's calories, fixed protein/veg items, and the staple that absorbs the rest.
Template = Dict[str, Tuple[float, List[Tuple[str, float]], str]]

_VEG_LUNCH = (0.35, [("pappu_toor_dal", 1), ("low_fat_paneer", 1), ("cucumber_carrot_salad", 1)], "phulka_roti")
_EGG_BREAKFAST = (0.25, [("whole_egg", 2), ("egg_white", 3)], "rolled_oats")

TEMPLATES: Dict[str, Template] = {
    "veg": {
        "breakfast": (0.25, [("low_fat_curd", 1)], "pesarattu"),
        "lunch": _VEG_LUNCH,
        "snack": (0.10, [("roasted_chana", 1)], "guava"),
        "dinner": (0.30, [("soya_chunks_dry", 1), ("palak_kura", 1)], "jowar_roti"),
    },
    "eggetarian": {
        "breakfast": _EGG_BREAKFAST,
        "lunch": _VEG_LUNCH,
        "snack": (0.10, [("hung_curd", 1)], "banana"),
        "dinner": (0.30, [("egg_bhurji", 1), ("moong_dal_cooked", 1)], "phulka_roti"),
    },
    "non_veg": {
        "breakfast": _EGG_BREAKFAST,
        "lunch": (0.35, [("chicken_curry_homestyle", 1), ("sambar", 1), ("cucumber_carrot_salad", 1)], "brown_rice_cooked"),
        "snack": (0.10, [("low_fat_curd", 1)], "banana"),
        "dinner": (0.30, [("grilled_fish", 1), ("dondakaya_fry", 1)], "phulka_roti"),
    },
}

MACROS = ("calories", "protein_g", "carbs_g", "fat_g")


def _item(food: Dict[str, Any], qty: float) -> Dict[str, Any]:
    return {
        "food_id": food["id"],
        "name_en": food["name_en"],
        "name_te": food.get("name_te", ""),
        "serving_label": food["serving_label"],
        "quantity": qty,
        **{k: round(float(food[k]) * qty, 1) for k in MACROS},
    }


def _sum(items: List[Dict[str, Any]]) -> Dict[str, float]:
    return {k: round(sum(i[k] for i in items), 1) for k in MACROS}


def _half(x: float) -> float:
    return max(0.5, round(x * 2) / 2)


def _build(template: Template, calories: int, protein_scale: float, whey_scoops: int) -> List[Dict[str, Any]]:
    foods = get_indian_foods_by_id()
    slots = []
    for slot, (share, fixed, staple_id) in template.items():
        fixed_items = []
        for fid, qty in fixed:
            food = foods[fid]
            # Shrink protein anchors when they would overshoot a capped (e.g. kidney) protein target.
            q = _half(qty * protein_scale) if float(food["protein_g"]) >= 8 else qty
            fixed_items.append(_item(food, q))
        if slot == "snack" and whey_scoops:
            fixed_items.append(_item(foods[WHEY_ID], whey_scoops))
        target = calories * share
        staple = foods[staple_id]
        room = target - sum(i["calories"] for i in fixed_items)
        staple_qty = min(4.0, _half(room / float(staple["calories"])))
        items = fixed_items + [_item(staple, staple_qty)]
        slots.append({"slot": slot, "target_kcal": int(round(target)), "items": items, "totals": _sum(items)})
    return slots


def build_meal_plan(
    diet_type: str,
    calories: int,
    protein_g: int,
    carbs_g: int,
    fat_g: int,
    weight_kg: float,
    allow_supplements: bool,
    basis: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    diet = diet_type if diet_type in TEMPLATES else "veg"
    template = TEMPLATES[diet]

    slots = _build(template, calories, 1.0, 0)
    food_protein = sum(s["totals"]["protein_g"] for s in slots)
    scale = 1.0
    if food_protein > protein_g * 1.1:
        scale = protein_g / food_protein
        slots = _build(template, calories, scale, 0)
        food_protein = sum(s["totals"]["protein_g"] for s in slots)

    gap = protein_g - food_protein
    # A gap under ~8 g is noise; anything larger gets a whole scoop rather than being rounded away.
    whey_scoops = min(2, math.ceil(gap / 24.0)) if allow_supplements and gap >= 8 else 0
    if whey_scoops:
        slots = _build(template, calories, scale, whey_scoops)

    day = _sum([i for s in slots for i in s["items"]])
    creatine_g = min(5, max(3, int(round(0.07 * weight_kg))))
    return {
        "diet_type": diet,
        "targets": {"calories": calories, "protein_g": protein_g, "carbs_g": carbs_g, "fat_g": fat_g},
        "slots": slots,
        "totals": day,
        "protein_gap_g": max(0, int(math.floor(protein_g - day["protein_g"]))),
        "supplements": {
            "creatine": {
                "allowed": allow_supplements,
                "dose_g": creatine_g,
                "timing": "Any time of day with water, every day including rest days.",
            },
            "whey": {
                "allowed": allow_supplements,
                "scoops": whey_scoops,
                "protein_g_per_scoop": 24,
                "reason": (
                    f"Food alone gives about {int(food_protein)} g of your {protein_g} g protein target."
                    if whey_scoops
                    else f"Planned meals give {int(food_protein)} g of your {protein_g} g protein, so no whey is needed."
                ),
            },
            "note": None if allow_supplements else "Supplements are off because of your kidney health flag.",
        },
        "basis": basis or {},
    }

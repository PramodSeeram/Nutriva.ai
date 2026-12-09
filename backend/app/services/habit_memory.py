"""3-layer coach memory builder: daily metrics -> compact rolling habit_summary -> live prompt context."""

from __future__ import annotations

from collections import Counter
from typing import Any, Dict, List

from app.core.database import NutrivaRepository, ist_date_str, today_ist


def build_compact_habit_summary(repo: NutrivaRepository, user_id: str) -> str:
    """Summarize 14-day adherence, steps, sleep, hydration, protein, and workouts."""
    profile = repo.ensure_profile(user_id)
    metrics = repo.list_daily_metrics(user_id, limit=14)
    meals = repo.list_meal_logs(user_id, limit=100)
    workouts = repo.list_workout_logs(user_id, limit=30)

    avg_steps = round(sum(int(m.get("steps") or 0) for m in metrics) / len(metrics)) if metrics else 0
    avg_water = round(sum(float(m.get("water_liters") or 0.0) for m in metrics) / len(metrics), 1) if metrics else 0.0
    sleep_vals = [float(m["sleep_hours"]) for m in metrics if m.get("sleep_hours") is not None]
    avg_sleep = round(sum(sleep_vals) / len(sleep_vals), 1) if sleep_vals else None

    confirmed_meals = [m for m in meals if m.get("user_confirmed", True)]
    food_counts: Counter[str] = Counter()
    for meal in confirmed_meals[:40]:
        for item in meal.get("items") or []:
            name = str(item.get("name_en") or item.get("food_id") or "")
            if name:
                food_counts[name] += 1
    top_foods = ", ".join(name for name, _ in food_counts.most_common(4)) or "none logged yet"

    pro_target = int(profile.get("daily_protein_target_g") or 150)
    cal_target = int(profile.get("daily_calorie_target") or 2100)
    sleep_part = f"{avg_sleep}h avg sleep" if avg_sleep is not None else "sleep not logged"
    summary = (
        f"Targets: {cal_target} kcal / {pro_target}g protein. "
        f"14d habits: {avg_steps} avg steps, {avg_water}L avg water, {sleep_part}, "
        f"{len(workouts)} recent workout entries. Frequent foods: {top_foods}."
    )
    return summary


def update_user_habit_memory(repo: NutrivaRepository, user_id: str) -> Dict[str, Any]:
    """Recompute and persist rolling habit_summary in user_coach_memory."""
    summary = build_compact_habit_summary(repo, user_id)
    updated = repo.update_coach_memory(user_id, {"habit_summary": summary})
    return {
        "user_id": user_id,
        "habit_summary": updated.get("habit_summary", summary),
        "updated_date": today_ist().isoformat(),
    }


# Nudge copy per language; "tenglish" reads Roman script, so it shares the English text.
NUDGE_TEXT: Dict[str, Dict[str, str]] = {
    "en": {
        "sleep_title": "Sleep recovery",
        "sleep_msg": "Only {sleep:.1f}h sleep logged. Working gym loads are reduced by 15% today.",
        "water_title": "Hydration check",
        "water_msg": "{water:.1f} L of {target:.1f} L logged today. Keep a bottle nearby.",
        "steps_title": "Daily steps",
        "steps_msg": "{steps:,} / {target:,} steps today. A short evening walk closes the gap.",
        "steps_msg_diabetes": "{steps:,} / {target:,} steps. A 15-minute walk after your next meal helps glucose control.",
        "protein_title": "Protein pacing",
        "protein_msg": "{eaten}g / {target}g protein logged today. Add {foods}.",
        "tdee_title": "Adaptive TDEE active",
        "tdee_msg": "Estimated real TDEE is {tdee} kcal/day based on your 14-day trend.",
    },
    "te": {
        "sleep_title": "నిద్ర విశ్రాంతి",
        "sleep_msg": "ఈ రోజు {sleep:.1f} గంటలే నిద్ర. ఈ రోజు వ్యాయామం 15% తగ్గించండి.",
        "water_title": "నీళ్లు తాగండి",
        "water_msg": "ఈ రోజు {water:.1f} లీ / {target:.1f} లీ నీళ్లు తాగారు. బాటిల్ దగ్గర ఉంచుకోండి.",
        "steps_title": "రోజువారీ నడక",
        "steps_msg": "ఈ రోజు {steps:,} / {target:,} అడుగులు. సాయంత్రం కొంచెం నడవండి.",
        "steps_msg_diabetes": "{steps:,} / {target:,} అడుగులు. తర్వాతి భోజనం అయ్యాక 15 నిమిషాలు నడవండి — షుగర్ నియంత్రణకు మంచిది.",
        "protein_title": "ప్రోటీన్",
        "protein_msg": "ఈ రోజు {eaten}g / {target}g ప్రోటీన్. {foods} చేర్చండి.",
        "tdee_title": "క్యాలరీ అంచనా",
        "tdee_msg": "గత 14 రోజుల ప్రకారం మీ రోజువారీ అవసరం సుమారు {tdee} kcal.",
    },
}

PROTEIN_FOODS = {
    "en": {"veg": "dal, paneer, curd or soya", "eggetarian": "eggs, paneer, curd or soya", "non_veg": "eggs, chicken, paneer or soya"},
    "te": {"veg": "పప్పు, పనీర్, పెరుగు లేదా సోయా", "eggetarian": "గుడ్లు, పనీర్, పెరుగు లేదా సోయా", "non_veg": "గుడ్లు, చికెన్, పనీర్ లేదా సోయా"},
}


def daily_water_target_l(weight_kg: float) -> float:
    """~35 ml per kg body weight, kept within 2-4 L."""
    return round(min(4.0, max(2.0, weight_kg * 0.035)), 1)


def generate_user_nudges(repo: NutrivaRepository, user_id: str) -> List[Dict[str, Any]]:
    """Build deterministic clinical & habit nudges for CoachNudge UI and Web Push."""
    profile = repo.ensure_profile(user_id)
    today_str = today_ist().isoformat()
    metric = repo.get_daily_metric(user_id, today_str) or {}
    meals = [
        m
        for m in repo.list_meal_logs(user_id, limit=30)
        if m.get("user_confirmed", True) and ist_date_str(str(m.get("logged_at", ""))) == today_str
    ]
    flags = profile.get("medical_flags") or {}
    lang = "te" if profile.get("preferred_language") == "te" else "en"
    t = NUDGE_TEXT[lang]
    nudges: List[Dict[str, Any]] = []

    def add(key: str, title: str, message: str, category: str, priority: str, href: str) -> None:
        nudges.append({"id": f"nudge-{key}-{today_str}", "title": title, "message": message, "category": category, "priority": priority, "action_href": href})

    sleep_h = metric.get("sleep_hours")
    if sleep_h is not None and float(sleep_h) < 5.5:
        add("sleep", t["sleep_title"], t["sleep_msg"].format(sleep=float(sleep_h)), "recovery", "warning", "/workouts/active")

    # Kidney patients may be fluid-restricted by their doctor, so no generic water target for them.
    if not flags.get("kidney_issue"):
        water = float(metric.get("water_liters") or 0.0)
        water_target = daily_water_target_l(float(profile.get("current_weight_kg") or 0.0))
        if water < water_target * 0.6:
            add("water", t["water_title"], t["water_msg"].format(water=water, target=water_target), "hydration", "action", "/dashboard")

    steps = int(metric.get("steps") or 0)
    steps_target = int(profile.get("daily_steps_target") or 0)
    if steps_target and steps < steps_target * 0.6:
        msg = t["steps_msg_diabetes" if flags.get("diabetes") else "steps_msg"].format(steps=steps, target=steps_target)
        add("steps", t["steps_title"], msg, "steps", "info", "/dashboard")

    pro_target = int(profile.get("daily_protein_target_g") or 0)
    pro_eaten = sum(float(m.get("total_protein_g") or 0.0) for m in meals)
    if pro_target and pro_eaten < pro_target * 0.5 and not flags.get("kidney_issue"):
        foods = PROTEIN_FOODS[lang].get(str(profile.get("diet_type")), PROTEIN_FOODS[lang]["veg"])
        add("protein", t["protein_title"], t["protein_msg"].format(eaten=round(pro_eaten), target=pro_target, foods=foods), "protein", "action", "/log/meal")

    memory = repo.get_coach_memory(user_id)
    if memory.get("estimated_real_tdee"):
        add("tdee", t["tdee_title"], t["tdee_msg"].format(tdee=memory["estimated_real_tdee"]), "tdee", "info", "/dashboard")

    return nudges

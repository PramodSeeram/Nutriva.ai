"""3-layer coach memory builder: daily metrics -> compact rolling habit_summary -> live prompt context."""

from __future__ import annotations

from collections import Counter
from typing import Any, Dict, List

from app.core.database import NutrivaRepository, today_ist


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


def generate_user_nudges(repo: NutrivaRepository, user_id: str) -> List[Dict[str, Any]]:
    """Build deterministic clinical & habit nudges for CoachNudge UI and Web Push."""
    profile = repo.ensure_profile(user_id)
    today_str = today_ist().isoformat()
    metric = repo.get_daily_metric(user_id, today_str) or {}
    meals = [
        m
        for m in repo.list_meal_logs(user_id, limit=30)
        if m.get("user_confirmed", True) and str(m.get("logged_at", ""))[:10] == today_str
    ]
    flags = profile.get("medical_flags") or {}
    nudges: List[Dict[str, Any]] = []

    sleep_h = metric.get("sleep_hours")
    if sleep_h is not None and float(sleep_h) < 5.5:
        nudges.append(
            {
                "id": f"nudge-sleep-{today_str}",
                "title": "Sleep Recovery Override",
                "message": f"Only {float(sleep_h):.1f}h sleep logged. Working gym loads are reduced by 15% today.",
                "category": "recovery",
                "priority": "warning",
                "action_href": "/workouts/active",
            }
        )

    water = float(metric.get("water_liters") or 0.0)
    if water < 2.0:
        nudges.append(
            {
                "id": f"nudge-water-{today_str}",
                "title": "Hydration Check",
                "message": f"{water:.1f}L logged today. Aim for 3.0L steady water intake.",
                "category": "hydration",
                "priority": "action",
                "action_href": "/dashboard",
            }
        )

    steps = int(metric.get("steps") or 0)
    steps_target = int(profile.get("daily_steps_target") or 9000)
    if steps < steps_target * 0.6:
        msg = (
            f"{steps:,} / {steps_target:,} steps. Take a 15-minute post-meal walk to help glucose control."
            if flags.get("diabetes")
            else f"{steps:,} / {steps_target:,} steps today. A short evening walk closes the gap."
        )
        nudges.append(
            {
                "id": f"nudge-steps-{today_str}",
                "title": "Daily Steps",
                "message": msg,
                "category": "steps",
                "priority": "info",
                "action_href": "/dashboard",
            }
        )

    pro_target = int(profile.get("daily_protein_target_g") or 150)
    pro_eaten = sum(float(m.get("total_protein_g") or 0.0) for m in meals)
    if pro_eaten < pro_target * 0.5 and not flags.get("kidney_issue"):
        nudges.append(
            {
                "id": f"nudge-protein-{today_str}",
                "title": "Protein Pacing",
                "message": f"{round(pro_eaten)}g / {pro_target}g protein logged today. Add paneer, eggs, soya, or chicken.",
                "category": "protein",
                "priority": "action",
                "action_href": "/log/meal",
            }
        )

    memory = repo.get_coach_memory(user_id)
    if memory.get("estimated_real_tdee"):
        nudges.append(
            {
                "id": f"nudge-tdee-{today_str}",
                "title": "Adaptive TDEE Active",
                "message": f"Estimated real TDEE is {memory['estimated_real_tdee']} kcal/day based on your 14-day trend.",
                "category": "tdee",
                "priority": "info",
                "action_href": "/dashboard",
            }
        )

    return nudges

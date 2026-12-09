"""Deterministic 14-day adaptive TDEE engine with >=11-day gate, outlier clamp, and calorie floors."""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from app.core.database import IST, NutrivaRepository, today_ist
from app.services.calculator import get_calorie_floor

REQUIRED_LOGGED_DAYS = 11
WINDOW_DAYS = 14
MAX_OUTLIER_DELTA_KCAL = 1000.0
CALORIE_ADJUSTMENT_STEP = 120
STEPS_ADJUSTMENT_STEP = 1500
KCAL_PER_KG_WEEK = 1100.0  # 7700 kcal/kg / 7 days


def _extract_ist_date(raw_iso: str) -> str:
    try:
        dt = datetime.fromisoformat(raw_iso.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(IST).date().isoformat()
    except ValueError:
        return raw_iso[:10]


def calculate_adaptive_tdee(
    daily_weights: Dict[str, float],
    daily_calories: Dict[str, int],
    current_calorie_target: int,
    current_steps_target: int = 9000,
    gender: str = "male",
    goal_type: str = "recomp",
    reference_date: Optional[date] = None,
) -> Dict[str, Any]:
    """Compute adaptive real TDEE over a 14-day window requiring >= 11 logged days."""
    ref = reference_date or today_ist()
    start_date = ref - timedelta(days=WINDOW_DAYS - 1)
    mid_date = start_date + timedelta(days=6)  # days 0..6 = start 7d, days 7..13 = end 7d

    valid_days: List[str] = []
    start_weights: List[float] = []
    end_weights: List[float] = []
    cal_values: List[int] = []

    for offset in range(WINDOW_DAYS):
        d = start_date + timedelta(days=offset)
        d_str = d.isoformat()
        w = daily_weights.get(d_str)
        c = daily_calories.get(d_str)
        if w is not None and w > 0 and c is not None and c > 0:
            valid_days.append(d_str)
            cal_values.append(int(c))
            if d <= mid_date:
                start_weights.append(float(w))
            else:
                end_weights.append(float(w))

    logged_days = len(valid_days)
    if logged_days < REQUIRED_LOGGED_DAYS or not start_weights or not end_weights:
        return {
            "sufficient_data": False,
            "logged_days": logged_days,
            "required_days": REQUIRED_LOGGED_DAYS,
            "estimated_real_tdee": None,
            "avg_calories": round(sum(cal_values) / len(cal_values)) if cal_values else None,
            "weight_lost_per_week_kg": None,
            "recommended_calorie_target": current_calorie_target,
            "recommended_steps_target": current_steps_target,
            "calorie_delta": 0,
            "steps_delta": 0,
            "recommendation": (
                f"Log both morning weight and meals for at least {REQUIRED_LOGGED_DAYS} of 14 days "
                f"({logged_days}/{REQUIRED_LOGGED_DAYS} logged) to unlock Adaptive TDEE."
            ),
        }

    start_7d_avg_kg = sum(start_weights) / len(start_weights)
    end_7d_avg_kg = sum(end_weights) / len(end_weights)
    weight_lost_per_week_kg = -(end_7d_avg_kg - start_7d_avg_kg)
    avg_calories = sum(cal_values) / len(cal_values)

    raw_delta_kcal = weight_lost_per_week_kg * KCAL_PER_KG_WEEK
    clamped_delta_kcal = max(-MAX_OUTLIER_DELTA_KCAL, min(MAX_OUTLIER_DELTA_KCAL, raw_delta_kcal))
    estimated_real_tdee = round(avg_calories + clamped_delta_kcal)

    floor = get_calorie_floor(gender)
    goal = (goal_type or "recomp").strip().lower()

    calorie_delta = 0
    steps_delta = 0
    rec_calories = max(floor, int(current_calorie_target))
    rec_steps = int(current_steps_target)

    if goal in ("fat_loss", "recomp", "lose_weight", "cut"):
        # Stalled or gaining while targeting loss/recomp
        if weight_lost_per_week_kg < 0.15:
            if rec_calories - CALORIE_ADJUSTMENT_STEP >= floor:
                calorie_delta = -CALORIE_ADJUSTMENT_STEP
                rec_calories -= CALORIE_ADJUSTMENT_STEP
                recommendation = (
                    f"Weight trend plateaued ({weight_lost_per_week_kg:+.2f} kg/wk). "
                    f"Lower daily target by {CALORIE_ADJUSTMENT_STEP} kcal to {rec_calories} kcal."
                )
            else:
                steps_delta = STEPS_ADJUSTMENT_STEP
                rec_steps += STEPS_ADJUSTMENT_STEP
                recommendation = (
                    f"At clinical calorie floor ({floor} kcal). Increase daily steps by "
                    f"+{STEPS_ADJUSTMENT_STEP} to {rec_steps} steps instead of cutting calories."
                )
        elif weight_lost_per_week_kg > 1.0:
            calorie_delta = CALORIE_ADJUSTMENT_STEP
            rec_calories += CALORIE_ADJUSTMENT_STEP
            recommendation = (
                f"Losing faster than 1.0 kg/wk ({weight_lost_per_week_kg:.2f} kg/wk). "
                f"Add +{CALORIE_ADJUSTMENT_STEP} kcal to {rec_calories} kcal to protect muscle."
            )
        else:
            recommendation = (
                f"On track ({weight_lost_per_week_kg:.2f} kg/wk). Keep {rec_calories} kcal and {rec_steps} steps steady."
            )
    elif goal in ("muscle_gain", "bulk", "gain"):
        if weight_lost_per_week_kg > 0.0:
            calorie_delta = CALORIE_ADJUSTMENT_STEP
            rec_calories += CALORIE_ADJUSTMENT_STEP
            recommendation = f"Weight trending down; add +{CALORIE_ADJUSTMENT_STEP} kcal to {rec_calories} kcal."
        else:
            recommendation = f"Lean gain on track; hold {rec_calories} kcal."
    else:
        if abs(weight_lost_per_week_kg) > 0.25:
            calorie_delta = CALORIE_ADJUSTMENT_STEP if weight_lost_per_week_kg > 0 else -CALORIE_ADJUSTMENT_STEP
            rec_calories = max(floor, rec_calories + calorie_delta)
            recommendation = f"Adjust maintenance intake by {calorie_delta:+d} kcal to {rec_calories} kcal."
        else:
            recommendation = f"Maintenance steady at {rec_calories} kcal."

    return {
        "sufficient_data": True,
        "logged_days": logged_days,
        "required_days": REQUIRED_LOGGED_DAYS,
        "start_7d_avg_kg": round(start_7d_avg_kg, 2),
        "end_7d_avg_kg": round(end_7d_avg_kg, 2),
        "weight_lost_per_week_kg": round(weight_lost_per_week_kg, 3),
        "avg_calories": round(avg_calories),
        "estimated_real_tdee": estimated_real_tdee,
        "recommended_calorie_target": rec_calories,
        "recommended_steps_target": rec_steps,
        "calorie_delta": calorie_delta,
        "steps_delta": steps_delta,
        "calorie_floor": floor,
        "recommendation": recommendation,
    }


def run_weekly_adaptive_tdee_for_user(
    repo: NutrivaRepository,
    user_id: str,
    reference_date: Optional[date] = None,
) -> Dict[str, Any]:
    """Load 14-day metrics & meals for user, compute adaptive TDEE, and persist to coach memory."""
    profile = repo.ensure_profile(user_id)
    metrics = repo.list_daily_metrics(user_id, limit=30)
    meals = repo.list_meal_logs(user_id, limit=500)

    daily_weights: Dict[str, float] = {}
    for row in metrics:
        d_str = str(row.get("metric_date") or "")
        if d_str and row.get("morning_weight_kg") is not None:
            daily_weights[d_str] = float(row["morning_weight_kg"])

    daily_calories: Dict[str, int] = {}
    for m in meals:
        if not m.get("user_confirmed", True):
            continue
        d_str = _extract_ist_date(str(m.get("logged_at") or ""))
        daily_calories[d_str] = daily_calories.get(d_str, 0) + int(m.get("total_calories") or 0)

    result = calculate_adaptive_tdee(
        daily_weights=daily_weights,
        daily_calories=daily_calories,
        current_calorie_target=int(profile.get("daily_calorie_target") or 2100),
        current_steps_target=int(profile.get("daily_steps_target") or 9000),
        gender=str(profile.get("gender") or "male"),
        goal_type=str(profile.get("goal_type") or "recomp"),
        reference_date=reference_date,
    )

    if result["sufficient_data"] and result["estimated_real_tdee"] is not None:
        updates: Dict[str, Any] = {"estimated_real_tdee": result["estimated_real_tdee"]}
        if result["calorie_delta"] != 0 or result["steps_delta"] != 0:
            updates["last_calorie_adjustment_at"] = today_ist().isoformat()
            repo.update_profile(
                user_id,
                {
                    "daily_calorie_target": result["recommended_calorie_target"],
                    "daily_steps_target": result["recommended_steps_target"],
                },
            )
        repo.update_coach_memory(user_id, updates)

    return {"user_id": user_id, **result}

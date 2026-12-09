"""Deterministic progressive overload and <5.5h sleep recovery override engine."""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from app.core.database import NutrivaRepository, today_ist
from app.services.workout_tracker import KG_PER_LB, kg_to_lbs

UPPER_INCREMENT_KG = 2.5
UPPER_INCREMENT_LBS = 5.0
LOWER_INCREMENT_KG = 5.0
LOWER_INCREMENT_LBS = 10.0
SLEEP_RECOVERY_THRESHOLD_HOURS = 5.5
SLEEP_REDUCTION_PERCENT = 15


def get_latest_sleep_hours(repo: NutrivaRepository, user_id: str) -> Optional[float]:
    """Return today's IST sleep_hours if logged, else most recent non-null sleep_hours."""
    today_str = today_ist().isoformat()
    today_row = repo.get_daily_metric(user_id, today_str)
    if today_row and today_row.get("sleep_hours") is not None:
        return float(today_row["sleep_hours"])
    for row in repo.list_daily_metrics(user_id, limit=7):
        if row.get("sleep_hours") is not None:
            return float(row["sleep_hours"])
    return None


def get_recovery_banner_status(repo: NutrivaRepository, user_id: str) -> Dict[str, Any]:
    """Compute sleep recovery override status for /api/workouts/recovery-banner."""
    sleep_hours = get_latest_sleep_hours(repo, user_id)
    active = sleep_hours is not None and sleep_hours < SLEEP_RECOVERY_THRESHOLD_HOURS
    message: Optional[str] = None
    if active:
        message = (
            f"Recovery override active: {sleep_hours:.1f}h sleep logged (< 5.5h). "
            f"Working weights reduced by {SLEEP_REDUCTION_PERCENT}% today to protect recovery."
        )
    return {
        "sleep_override_active": active,
        "sleep_hours": sleep_hours,
        "message": message,
        "reduction_percent": SLEEP_REDUCTION_PERCENT if active else 0,
    }


def _resolve_target_rep_max(
    repo: NutrivaRepository,
    user_id: str,
    machine_id: str,
    explicit_target: Optional[int] = None,
) -> int:
    if explicit_target is not None and explicit_target > 0:
        return int(explicit_target)
    plans = repo.list_workout_plans(user_id)
    active_plan = next((p for p in plans if p.get("is_active")), None)
    if active_plan:
        for day_val in (active_plan.get("days") or {}).values():
            if not isinstance(day_val, dict):
                continue
            for ex in day_val.get("exercises") or []:
                if str(ex.get("machine_id")) == machine_id:
                    return int(ex.get("target_rep_max") or 12)
    return 12


def compute_overload_recommendation(
    machine_id: str,
    logs: List[Dict[str, Any]],
    machine: Optional[Dict[str, Any]] = None,
    display_unit: str = "kg",
    target_rep_max: int = 12,
    sleep_hours: Optional[float] = None,
) -> Optional[Dict[str, Any]]:
    """Compute deterministic progressive overload or 15% sleep recovery override."""
    if not logs:
        return None

    ordered = sorted(logs, key=lambda r: str(r.get("logged_at") or ""), reverse=True)
    latest = ordered[0]
    exercise_name = str(latest.get("exercise_name") or (machine.get("name") if machine else machine_id))
    body_region = str((machine.get("body_region") if machine else None) or "upper").lower()
    load_mode = str(latest.get("load_mode") or (machine.get("load_mode") if machine else "total_added")).lower()

    working_sets = [
        s
        for s in (latest.get("sets") or [])
        if str(s.get("set_type", "working")).lower() != "warmup" and s.get("completed", True)
    ]

    if load_mode == "cardio" or body_region in ("cardio", "mobility") or not working_sets:
        return {
            "machine_id": machine_id,
            "exercise_name": exercise_name,
            "action": "hold",
            "recommended_weight_kg": 0.0,
            "recommended_weight_lbs": 0.0,
            "delta_kg": 0.0,
            "delta_lbs": 0.0,
            "reason": "Maintain steady Zone 2 pacing and duration progression.",
            "sleep_override_active": bool(sleep_hours is not None and sleep_hours < SLEEP_RECOVERY_THRESHOLD_HOURS),
            "sleep_hours": sleep_hours,
        }

    current_kg = float(
        latest.get("best_set_weight_kg")
        or max((float(s.get("total_effective_kg") or 0.0) for s in working_sets), default=0.0)
    )
    current_lbs = kg_to_lbs(current_kg)

    # Sleep < 5.5h triggers 15% recovery reduction override
    if sleep_hours is not None and sleep_hours < SLEEP_RECOVERY_THRESHOLD_HOURS:
        rec_kg = round(current_kg * (1.0 - SLEEP_REDUCTION_PERCENT / 100.0), 2)
        rec_lbs = round(kg_to_lbs(rec_kg), 2)
        delta_kg = round(rec_kg - current_kg, 2)
        delta_lbs = round(rec_lbs - current_lbs, 2)
        return {
            "machine_id": machine_id,
            "exercise_name": exercise_name,
            "action": "recovery_reduce",
            "recommended_weight_kg": rec_kg,
            "recommended_weight_lbs": rec_lbs,
            "delta_kg": delta_kg,
            "delta_lbs": delta_lbs,
            "reason": f"Sleep {sleep_hours:.1f}h (< 5.5h) triggered a 15% recovery load reduction.",
            "sleep_override_active": True,
            "sleep_hours": sleep_hours,
        }

    all_hit_target = all(int(s.get("reps") or 0) >= target_rep_max for s in working_sets)
    if all_hit_target:
        is_lower = body_region == "lower"
        if display_unit == "lbs":
            inc_lbs = LOWER_INCREMENT_LBS if is_lower else UPPER_INCREMENT_LBS
            inc_kg = round(inc_lbs * KG_PER_LB, 2)
        else:
            inc_kg = LOWER_INCREMENT_KG if is_lower else UPPER_INCREMENT_KG
            inc_lbs = round(kg_to_lbs(inc_kg), 2)

        rec_kg = round(current_kg + inc_kg, 2)
        rec_lbs = round(current_lbs + inc_lbs, 2)
        region_label = "lower-body" if is_lower else "upper-body"
        return {
            "machine_id": machine_id,
            "exercise_name": exercise_name,
            "action": "increase",
            "recommended_weight_kg": rec_kg,
            "recommended_weight_lbs": rec_lbs,
            "delta_kg": round(inc_kg, 2),
            "delta_lbs": round(inc_lbs, 2),
            "reason": (
                f"All {len(working_sets)} working sets hit >= {target_rep_max} reps. "
                f"Increase {region_label} load by +{inc_lbs:g} lbs (+{inc_kg:g} kg)."
            ),
            "sleep_override_active": False,
            "sleep_hours": sleep_hours,
        }

    return {
        "machine_id": machine_id,
        "exercise_name": exercise_name,
        "action": "hold",
        "recommended_weight_kg": round(current_kg, 2),
        "recommended_weight_lbs": round(current_lbs, 2),
        "delta_kg": 0.0,
        "delta_lbs": 0.0,
        "reason": f"Keep load steady until all working sets reach {target_rep_max} reps.",
        "sleep_override_active": False,
        "sleep_hours": sleep_hours,
    }


def compute_machine_overload(
    repo: NutrivaRepository,
    user_id: str,
    machine_id: str,
    logs: List[Dict[str, Any]],
    machine: Optional[Dict[str, Any]] = None,
    display_unit: str = "kg",
    explicit_target_rep_max: Optional[int] = None,
) -> Optional[Dict[str, Any]]:
    """Repository-aware wrapper wired into /api/workouts/progress/{machine_id}."""
    target_rep_max = _resolve_target_rep_max(repo, user_id, machine_id, explicit_target_rep_max)
    sleep_hours = get_latest_sleep_hours(repo, user_id)
    return compute_overload_recommendation(
        machine_id=machine_id,
        logs=logs,
        machine=machine,
        display_unit=display_unit,
        target_rep_max=target_rep_max,
        sleep_hours=sleep_hours,
    )

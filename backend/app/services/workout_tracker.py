"""Deterministic mixed lbs/kg strength tracking, load modes, 1RM, and PR math."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Tuple

KG_PER_LB: float = 0.45359237
DATA_DIR = Path(__file__).resolve().parent.parent / "data"

VALID_UNITS = {"lbs", "kg"}
VALID_LOAD_MODES = {"per_side", "total_added", "pin_stack", "bodyweight_assist", "cardio"}
NON_WORKING_SET_TYPES = {"warmup"}


def lbs_to_kg(lbs: float) -> float:
    """Convert pounds to kilograms using exact international avoirdupois constant."""
    return float(lbs) * KG_PER_LB


def kg_to_lbs(kg: float) -> float:
    """Convert kilograms to pounds using exact international avoirdupois constant."""
    return float(kg) / KG_PER_LB


def to_kg(weight: float, unit: str) -> float:
    """Convert weight in 'lbs' or 'kg' to kilograms."""
    normalized_unit = unit.lower().strip()
    if normalized_unit == "kg":
        return float(weight)
    if normalized_unit == "lbs":
        return lbs_to_kg(float(weight))
    raise ValueError(f"Unsupported weight unit: {unit!r}. Expected 'lbs' or 'kg'.")


def from_kg(weight_kg: float, unit: str) -> float:
    """Convert kilograms to target display unit ('lbs' or 'kg')."""
    normalized_unit = unit.lower().strip()
    if normalized_unit == "kg":
        return float(weight_kg)
    if normalized_unit == "lbs":
        return kg_to_lbs(float(weight_kg))
    raise ValueError(f"Unsupported weight unit: {unit!r}. Expected 'lbs' or 'kg'.")


def load_gym_machines() -> List[Dict[str, Any]]:
    """Load canonical gym machine definitions from gym_machines.json."""
    path = DATA_DIR / "gym_machines.json"
    if not path.exists():
        return []
    with path.open("r", encoding="utf-8") as fh:
        data = json.load(fh)
    if isinstance(data, dict) and "machines" in data:
        return list(data["machines"])
    if isinstance(data, list):
        return list(data)
    return []


def get_machine_map() -> Dict[str, Dict[str, Any]]:
    """Return mapping of machine_id -> machine metadata."""
    return {str(m["id"]): m for m in load_gym_machines() if isinstance(m, dict) and "id" in m}


def resolve_machine_start_kg(machine: Optional[Dict[str, Any]]) -> float:
    """Resolve canonical starting resistance in kg from machine metadata."""
    if not machine:
        return 0.0
    start_kg = machine.get("start_weight_kg")
    start_lbs = machine.get("start_weight_lbs")
    if start_kg is not None and float(start_kg) > 0:
        return float(start_kg)
    if start_lbs is not None and float(start_lbs) > 0:
        return lbs_to_kg(float(start_lbs))
    return 0.0


def epley_1rm_kg(weight_kg: float, reps: int) -> float:
    """Compute Epley estimated 1RM in kg (returns weight for 1 rep, 0 for <=0)."""
    if weight_kg <= 0 or reps <= 0:
        return 0.0
    if reps == 1:
        return round(float(weight_kg), 4)
    return round(float(weight_kg) * (1.0 + float(reps) / 30.0), 4)


def compute_effective_weight_kg(
    entered_weight: float,
    entered_unit: str,
    load_mode: str,
    include_start_weight: bool = True,
    start_weight_kg: float = 0.0,
    user_current_weight_kg: Optional[float] = None,
    bilateral: bool = True,
) -> Tuple[float, float]:
    """Compute (normalized_added_kg, total_effective_kg) with zero drift.

    Supports all 5 load modes:
    - per_side: bilateral added*2 + start_kg*2 when include_start_weight=True
    - total_added: added + start_kg when include_start_weight=True
    - pin_stack: added (machine stack already reflects total load)
    - bodyweight_assist: max(0.0, user_current_weight_kg - assist_kg)
    - cardio: 0.0
    """
    mode = load_mode.lower().strip()
    if mode not in VALID_LOAD_MODES:
        raise ValueError(f"Unsupported load_mode: {load_mode!r}")

    added_kg = max(0.0, to_kg(float(entered_weight), entered_unit))
    start_kg = max(0.0, float(start_weight_kg or 0.0))

    if mode == "per_side":
        multiplier = 2.0 if bilateral else 1.0
        base = start_kg * multiplier if include_start_weight else 0.0
        effective_kg = added_kg * multiplier + base
    elif mode == "total_added":
        base = start_kg if include_start_weight else 0.0
        effective_kg = added_kg + base
    elif mode == "pin_stack":
        effective_kg = added_kg
    elif mode == "bodyweight_assist":
        bodyweight = max(0.0, float(user_current_weight_kg or 0.0))
        effective_kg = max(0.0, bodyweight - added_kg)
    else:  # cardio
        effective_kg = 0.0

    return round(added_kg, 4), round(effective_kg, 4)


def _extract_prior_bests(prior_logs: Iterable[Dict[str, Any]]) -> Tuple[float, float]:
    """Find historical max working weight (kg) and Epley 1RM (kg) across logs."""
    best_weight = 0.0
    best_1rm = 0.0
    for log in prior_logs:
        best_weight = max(best_weight, float(log.get("best_set_weight_kg") or 0.0))
        best_1rm = max(best_1rm, float(log.get("estimated_1rm_kg") or 0.0))
        for s in log.get("sets") or []:
            if str(s.get("set_type", "working")).lower() in NON_WORKING_SET_TYPES:
                continue
            if not s.get("completed", True):
                continue
            eff = float(s.get("total_effective_kg") or 0.0)
            reps = int(s.get("reps") or 0)
            best_weight = max(best_weight, eff)
            if eff > 0 and reps > 0:
                set_1rm = float(s.get("estimated_1rm_kg") or epley_1rm_kg(eff, reps))
                best_1rm = max(best_1rm, set_1rm)
    return best_weight, best_1rm


def process_workout_sets(
    sets: List[Dict[str, Any]],
    load_mode: str,
    include_start_weight: bool = True,
    start_weight_kg: float = 0.0,
    user_current_weight_kg: Optional[float] = None,
    bilateral: bool = True,
    prior_logs: Optional[Iterable[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """Normalize sets, exclude warmups from metrics, and detect cross-unit PRs."""
    running_best_weight, running_best_1rm = _extract_prior_bests(prior_logs or [])
    eps = 1e-3

    normalized_sets: List[Dict[str, Any]] = []
    total_working_sets = 0
    total_volume_kg = 0.0
    best_set_weight_kg = 0.0
    estimated_1rm_kg = 0.0
    pr_earned = False

    for idx, raw in enumerate(sets, start=1):
        set_number = int(raw.get("set_number") or idx)
        set_type = str(raw.get("set_type") or "working").lower().strip()
        entered_weight = float(raw.get("entered_weight") or 0.0)
        entered_unit = str(raw.get("entered_unit") or "kg").lower().strip()
        reps = int(raw.get("reps") or 0)
        rpe = raw.get("rpe")
        completed = bool(raw.get("completed", True))

        normalized_added_kg, total_effective_kg = compute_effective_weight_kg(
            entered_weight=entered_weight,
            entered_unit=entered_unit,
            load_mode=load_mode,
            include_start_weight=include_start_weight,
            start_weight_kg=start_weight_kg,
            user_current_weight_kg=user_current_weight_kg,
            bilateral=bilateral,
        )

        is_working = (
            set_type not in NON_WORKING_SET_TYPES
            and load_mode != "cardio"
            and completed
        )

        if not is_working:
            set_1rm = 0.0
            set_volume = 0.0
            is_pr = False
        else:
            total_working_sets += 1
            set_volume = round(total_effective_kg * reps, 4)
            total_volume_kg += set_volume
            set_1rm = epley_1rm_kg(total_effective_kg, reps)
            best_set_weight_kg = max(best_set_weight_kg, total_effective_kg)
            estimated_1rm_kg = max(estimated_1rm_kg, set_1rm)

            if total_effective_kg > 0 and reps > 0 and (
                total_effective_kg > running_best_weight + eps
                or set_1rm > running_best_1rm + eps
            ):
                is_pr = True
                pr_earned = True
                running_best_weight = max(running_best_weight, total_effective_kg)
                running_best_1rm = max(running_best_1rm, set_1rm)
            else:
                is_pr = False

        normalized_sets.append(
            {
                "set_number": set_number,
                "set_type": set_type,
                "entered_weight": entered_weight,
                "entered_unit": entered_unit,
                "reps": reps,
                "rpe": float(rpe) if rpe is not None else None,
                "completed": completed,
                "normalized_added_kg": normalized_added_kg,
                "total_effective_kg": total_effective_kg,
                "estimated_1rm_kg": set_1rm,
                "volume_kg": set_volume,
                "is_pr": is_pr,
            }
        )

    return {
        "sets": normalized_sets,
        "total_working_sets": total_working_sets,
        "total_volume_kg": round(total_volume_kg, 4),
        "best_set_weight_kg": round(best_set_weight_kg, 4),
        "estimated_1rm_kg": round(estimated_1rm_kg, 4),
        "pr_earned": pr_earned,
    }


def convert_workout_series(
    logs: List[Dict[str, Any]],
    target_unit: str = "kg",
) -> List[Dict[str, Any]]:
    """Build chronologically ordered progress series converted to target_unit."""
    ordered = sorted(logs, key=lambda row: str(row.get("logged_at") or ""))
    series: List[Dict[str, Any]] = []
    for log in ordered:
        best_kg = float(log.get("best_set_weight_kg") or 0.0)
        e1rm_kg = float(log.get("estimated_1rm_kg") or 0.0)
        vol_kg = float(log.get("total_volume_kg") or 0.0)
        sets = log.get("sets") or []
        has_pr = any(bool(s.get("is_pr")) for s in sets)
        series.append(
            {
                "id": log.get("id"),
                "logged_at": log.get("logged_at"),
                "day_key": log.get("day_key", "adhoc"),
                "input_unit": log.get("input_unit", "kg"),
                "load_mode": log.get("load_mode", "total_added"),
                "total_working_sets": int(log.get("total_working_sets") or 0),
                "best_set_weight_kg": round(best_kg, 4),
                "estimated_1rm_kg": round(e1rm_kg, 4),
                "total_volume_kg": round(vol_kg, 4),
                "best_set_weight_display": round(from_kg(best_kg, target_unit), 2),
                "estimated_1rm_display": round(from_kg(e1rm_kg, target_unit), 2),
                "total_volume_display": round(from_kg(vol_kg, target_unit), 2),
                "display_unit": target_unit,
                "is_pr": has_pr,
                "sets": sets,
                "duration_mins": int(log.get("duration_mins") or 0),
                "cardio_metrics": log.get("cardio_metrics"),
                "notes": log.get("notes", ""),
            }
        )
    return series

"""Workouts router: machines, presets with joint_pain guardrails, plans, sessions, progress, and external sync."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.auth import AuthenticatedUser, get_current_user
from app.core.config import Settings, get_settings
from app.core.database import NutrivaRepository
from app.schemas.workout import (
    ExternalWorkoutSyncRequest,
    MachineOut,
    WeightUnit,
    WorkoutPlanUpsertRequest,
    WorkoutSessionLogRequest,
)
from app.services import guardrails
from app.services.workout_tracker import (
    convert_workout_series,
    from_kg,
    get_machine_map,
    load_gym_machines,
    process_workout_sets,
    resolve_machine_start_kg,
)

router = APIRouter(prefix="/api/workouts", tags=["workouts"])
DATA_DIR = Path(__file__).resolve().parent.parent / "data"


def get_repo(settings: Settings = Depends(get_settings)) -> NutrivaRepository:
    """Provide repository bound to active settings."""
    return NutrivaRepository(settings=settings)


def _load_default_splits() -> List[Dict[str, Any]]:
    path = DATA_DIR / "default_splits.json"
    if not path.exists():
        return []
    with path.open("r", encoding="utf-8") as fh:
        data = json.load(fh)
    if isinstance(data, dict) and "splits" in data:
        return list(data["splits"])
    if isinstance(data, list):
        return list(data)
    return []


def _apply_joint_pain_guardrail(
    split: Dict[str, Any],
    medical_flags: Dict[str, Any],
    machine_map: Dict[str, Dict[str, Any]],
) -> Dict[str, Any]:
    """Dynamically filter/swap high_impact or axial_load exercises when joint_pain is True."""
    return guardrails.apply_joint_pain_to_split(
        split,
        machine_map,
        joint_pain=bool(medical_flags.get("joint_pain")),
    )


CUSTOM_MACHINES_PLAN_PREFIX = "__custom_machines__:"


def _extract_user_custom_machines(
    repo: NutrivaRepository,
    user_id: str,
    known_ids: set[str],
) -> List[Dict[str, Any]]:
    custom: Dict[str, Dict[str, Any]] = {}
    for plan in repo.list_workout_plans(user_id):
        if str(plan.get("name", "")).startswith(CUSTOM_MACHINES_PLAN_PREFIX):
            saved_custom = (plan.get("days") or {}).get("machines") or []
            for m in saved_custom:
                mid = str(m.get("id") or "")
                if mid and mid not in known_ids:
                    custom[mid] = {**m, "is_custom": True}
            continue
        for day_val in (plan.get("days") or {}).values():
            if not isinstance(day_val, dict):
                continue
            for ex in day_val.get("exercises") or []:
                mid = str(ex.get("machine_id") or "")
                if mid and mid not in known_ids and mid not in custom:
                    custom[mid] = {
                        "id": mid,
                        "name": ex.get("exercise_name", mid),
                        "brand": "Custom",
                        "body_region": "upper",
                        "load_mode": ex.get("load_mode", "total_added"),
                        "default_unit": ex.get("default_unit", "kg"),
                        "start_weight_lbs": 0.0,
                        "start_weight_kg": 0.0,
                        "high_impact": False,
                        "axial_load": False,
                        "qr_nfc": False,
                        "primary_muscles": [],
                        "secondary_muscles": [],
                        "is_custom": True,
                    }
    for log in repo.list_workout_logs(user_id, limit=200):
        mid = str(log.get("machine_id") or "")
        if mid and mid not in known_ids and mid not in custom:
            custom[mid] = {
                "id": mid,
                "name": log.get("exercise_name", mid),
                "brand": "Custom",
                "body_region": "cardio" if log.get("load_mode") == "cardio" else "upper",
                "load_mode": log.get("load_mode", "total_added"),
                "default_unit": log.get("input_unit", "kg"),
                "start_weight_lbs": 0.0,
                "start_weight_kg": 0.0,
                "high_impact": False,
                "axial_load": False,
                "qr_nfc": False,
                "primary_muscles": [],
                "secondary_muscles": [],
                "is_custom": True,
            }
    return list(custom.values())


@router.get("/machines")
def list_machines(
    user: AuthenticatedUser = Depends(get_current_user),
    repo: NutrivaRepository = Depends(get_repo),
) -> Dict[str, Any]:
    """Return all canonical gym machines plus user-defined custom exercises."""
    base_machines = load_gym_machines()
    known_ids = {str(m["id"]) for m in base_machines if "id" in m}
    custom_machines = _extract_user_custom_machines(repo, user.user_id, known_ids)
    return {
        "machines": base_machines + custom_machines,
        "count": len(base_machines) + len(custom_machines),
    }


@router.post("/machines", status_code=status.HTTP_201_CREATED)
def create_custom_machine(
    payload: MachineOut,
    user: AuthenticatedUser = Depends(get_current_user),
    repo: NutrivaRepository = Depends(get_repo),
) -> Dict[str, Any]:
    """Register a custom gym machine/exercise for the authenticated user."""
    machine_dict = payload.model_dump()
    machine_dict["is_custom"] = True
    plans = repo.list_workout_plans(user.user_id)
    holder = next((p for p in plans if str(p.get("name", "")).startswith(CUSTOM_MACHINES_PLAN_PREFIX)), None)
    existing_list = list((holder.get("days") or {}).get("machines") or []) if holder else []
    existing_list = [m for m in existing_list if m.get("id") != machine_dict["id"]]
    existing_list.append(machine_dict)
    repo.upsert_workout_plan(
        user.user_id,
        {
            "name": f"{CUSTOM_MACHINES_PLAN_PREFIX}{user.user_id}",
            "is_active": False,
            "days": {"machines": existing_list},
        },
        plan_id=holder["id"] if holder else None,
    )
    return machine_dict


@router.get("/presets")
def list_preset_splits(
    user: AuthenticatedUser = Depends(get_current_user),
    repo: NutrivaRepository = Depends(get_repo),
) -> Dict[str, Any]:
    """Return default workout splits filtered dynamically by user medical guardrails."""
    profile = repo.ensure_profile(user.user_id, user.email)
    medical_flags = profile.get("medical_flags") or {}
    machine_map = get_machine_map()
    splits = _load_default_splits()
    filtered = [_apply_joint_pain_guardrail(s, medical_flags, machine_map) for s in splits]
    return {
        "presets": filtered,
        "joint_pain_active": bool(medical_flags.get("joint_pain", False)),
    }


@router.get("/plans")
def get_workout_plans(
    user: AuthenticatedUser = Depends(get_current_user),
    repo: NutrivaRepository = Depends(get_repo),
) -> Dict[str, Any]:
    """List user's saved workout split plans."""
    plans = [
        p
        for p in repo.list_workout_plans(user.user_id)
        if not str(p.get("name", "")).startswith(CUSTOM_MACHINES_PLAN_PREFIX)
    ]
    active = next((p for p in plans if p.get("is_active")), plans[0] if plans else None)
    return {"plans": plans, "active_plan": active}


@router.post("/plans", status_code=status.HTTP_201_CREATED)
def create_workout_plan(
    payload: WorkoutPlanUpsertRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    repo: NutrivaRepository = Depends(get_repo),
) -> Dict[str, Any]:
    """Create or activate a weekly workout split plan."""
    saved = repo.upsert_workout_plan(
        user.user_id,
        {"name": payload.name, "is_active": payload.is_active, "days": payload.days},
        plan_id=payload.id,
    )
    return {"plan": saved}


@router.put("/plans")
def update_workout_plan(
    payload: WorkoutPlanUpsertRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    repo: NutrivaRepository = Depends(get_repo),
) -> Dict[str, Any]:
    """Update an existing weekly workout split plan (or create if id omitted)."""
    saved = repo.upsert_workout_plan(
        user.user_id,
        {"name": payload.name, "is_active": payload.is_active, "days": payload.days},
        plan_id=payload.id,
    )
    return {"plan": saved}


@router.get("/sessions")
def list_workout_sessions(
    machine_id: Optional[str] = Query(default=None),
    since_iso: Optional[str] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=500),
    user: AuthenticatedUser = Depends(get_current_user),
    repo: NutrivaRepository = Depends(get_repo),
) -> Dict[str, Any]:
    """List logged exercise sessions scoped to authenticated user."""
    logs = repo.list_workout_logs(
        user.user_id,
        machine_id=machine_id,
        since_iso=since_iso,
        limit=limit,
    )
    return {"sessions": logs, "count": len(logs)}


def _persist_session(
    repo: NutrivaRepository,
    user_id: str,
    email: str,
    machine_id: str,
    exercise_name: str,
    input_unit: WeightUnit,
    load_mode: Optional[str],
    include_start_weight: bool,
    bilateral: bool,
    sets_raw: List[Dict[str, Any]],
    plan_id: Optional[str] = None,
    day_key: str = "adhoc",
    logged_at: Optional[str] = None,
    duration_mins: int = 0,
    cardio_metrics: Optional[Dict[str, Any]] = None,
    notes: str = "",
    source: str = "manual",
) -> Dict[str, Any]:
    profile = repo.ensure_profile(user_id, email)
    machine = get_machine_map().get(machine_id)
    effective_mode = load_mode or (machine.get("load_mode") if machine else None) or "total_added"
    start_kg = resolve_machine_start_kg(machine)
    user_weight_kg = float(profile.get("current_weight_kg") or 0.0)

    # Presets and other users' plans are not valid FK targets; keep the log but drop the link.
    if plan_id and plan_id not in {p.get("id") for p in repo.list_workout_plans(user_id)}:
        plan_id = None

    prior_logs = repo.list_workout_logs(user_id, machine_id=machine_id, limit=500)
    processed = process_workout_sets(
        sets=sets_raw,
        load_mode=effective_mode,
        include_start_weight=include_start_weight,
        start_weight_kg=start_kg,
        user_current_weight_kg=user_weight_kg,
        bilateral=bilateral,
        prior_logs=prior_logs,
    )

    saved = repo.create_workout_log(
        user_id,
        {
            "plan_id": plan_id,
            "day_key": day_key,
            "logged_at": logged_at,
            "machine_id": machine_id,
            "exercise_name": exercise_name,
            "input_unit": input_unit,
            "load_mode": effective_mode,
            "include_start_weight": include_start_weight,
            "sets": processed["sets"],
            "total_working_sets": processed["total_working_sets"],
            "total_volume_kg": processed["total_volume_kg"],
            "best_set_weight_kg": processed["best_set_weight_kg"],
            "estimated_1rm_kg": processed["estimated_1rm_kg"],
            "duration_mins": duration_mins,
            "cardio_metrics": cardio_metrics,
            "notes": notes,
            "source": source,
        },
    )
    pr_sets = [s for s in processed["sets"] if s.get("is_pr")]
    return {
        "session": saved,
        "pr_earned": processed["pr_earned"],
        "pr_sets": pr_sets,
    }


@router.post("/sessions", status_code=status.HTTP_201_CREATED)
def log_workout_session(
    payload: WorkoutSessionLogRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    repo: NutrivaRepository = Depends(get_repo),
) -> Dict[str, Any]:
    """Log an exercise session with dual-value lbs/kg storage and cross-unit PR detection."""
    return _persist_session(
        repo=repo,
        user_id=user.user_id,
        email=user.email,
        machine_id=payload.machine_id,
        exercise_name=payload.exercise_name,
        input_unit=payload.input_unit,
        load_mode=payload.load_mode,
        include_start_weight=payload.include_start_weight,
        bilateral=payload.bilateral,
        sets_raw=[s.model_dump() for s in payload.sets],
        plan_id=payload.plan_id,
        day_key=payload.day_key,
        logged_at=payload.logged_at,
        duration_mins=payload.duration_mins,
        cardio_metrics=payload.cardio_metrics,
        notes=payload.notes,
        source=payload.source,
    )


@router.get("/recovery-banner")
def get_recovery_banner(
    user: AuthenticatedUser = Depends(get_current_user),
    repo: NutrivaRepository = Depends(get_repo),
) -> Dict[str, Any]:
    """Return sleep recovery override banner status (<5.5h sleep -> 15% reduction)."""
    from app.services.progressive_overload import get_recovery_banner_status

    return get_recovery_banner_status(repo, user.user_id)


@router.get("/progress/{machine_id}")
def get_machine_progress(
    machine_id: str,
    unit: Optional[WeightUnit] = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    user: AuthenticatedUser = Depends(get_current_user),
    repo: NutrivaRepository = Depends(get_repo),
) -> Dict[str, Any]:
    """Return dated logs, unit-convertible series, PRs, and progressive overload guidance."""
    profile = repo.ensure_profile(user.user_id, user.email)
    machine = get_machine_map().get(machine_id)
    target_unit: WeightUnit = unit or profile.get("preferred_weight_unit") or (machine.get("default_unit") if machine else "kg") or "kg"

    logs = repo.list_workout_logs(user.user_id, machine_id=machine_id, limit=limit)
    series = convert_workout_series(logs, target_unit=target_unit)

    best_weight_kg = max((float(l.get("best_set_weight_kg") or 0.0) for l in logs), default=0.0)
    best_1rm_kg = max((float(l.get("estimated_1rm_kg") or 0.0) for l in logs), default=0.0)
    best_session_volume_kg = max((float(l.get("total_volume_kg") or 0.0) for l in logs), default=0.0)
    total_volume_kg = sum(float(l.get("total_volume_kg") or 0.0) for l in logs)

    series_with_dates = [
        {**pt, "date": str(pt.get("logged_at") or "")[:10]}
        for pt in series
    ]

    overload_recommendation: Optional[Dict[str, Any]] = None
    try:
        from app.services import progressive_overload

        if hasattr(progressive_overload, "compute_machine_overload"):
            overload_recommendation = progressive_overload.compute_machine_overload(
                repo=repo,
                user_id=user.user_id,
                machine_id=machine_id,
                logs=logs,
                machine=machine,
                display_unit=target_unit,
            )
    except ImportError:
        overload_recommendation = None

    return {
        "machine_id": machine_id,
        "machine": machine,
        "display_unit": target_unit,
        "total_sessions": len(logs),
        "all_time_best_weight_kg": round(best_weight_kg, 4),
        "all_time_best_1rm_kg": round(best_1rm_kg, 4),
        "all_time_best_volume_kg": round(best_session_volume_kg, 4),
        "best_set_weight_kg": round(best_weight_kg, 4),
        "best_set_weight_display": round(from_kg(best_weight_kg, target_unit), 2),
        "estimated_1rm_kg": round(best_1rm_kg, 4),
        "estimated_1rm_display": round(from_kg(best_1rm_kg, target_unit), 2),
        "total_volume_kg": round(total_volume_kg, 4),
        "total_volume_display": round(from_kg(total_volume_kg, target_unit), 2),
        "history": series_with_dates,
        "series": series_with_dates,
        "overload_recommendation": overload_recommendation,
    }


def _resolve_external_machine(
    payload: ExternalWorkoutSyncRequest,
    machine_map: Dict[str, Dict[str, Any]],
) -> tuple[str, Optional[Dict[str, Any]]]:
    if payload.machine_id:
        return payload.machine_id, machine_map.get(payload.machine_id)
    if payload.qr_nfc_payload:
        needle = payload.qr_nfc_payload.lower().strip()
        for mid, meta in machine_map.items():
            if mid.lower() in needle or str(meta.get("name", "")).lower() in needle:
                return mid, meta
    name_needle = payload.exercise_name.lower().strip()
    for mid, meta in machine_map.items():
        if str(meta.get("name", "")).lower() == name_needle or name_needle in str(meta.get("name", "")).lower():
            return mid, meta
    slug = "_".join(name_needle.split()) or "external_exercise"
    return slug, None


@router.post("/sync-external", status_code=status.HTTP_201_CREATED)
def sync_external_workout(
    payload: ExternalWorkoutSyncRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    repo: NutrivaRepository = Depends(get_repo),
) -> Dict[str, Any]:
    """Ingest workouts from Android Health Connect or Life Fitness / Panatta QR-NFC."""
    machine_map = get_machine_map()
    machine_id, machine = _resolve_external_machine(payload, machine_map)
    if not machine_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Unable to resolve machine_id")

    return _persist_session(
        repo=repo,
        user_id=user.user_id,
        email=user.email,
        machine_id=machine_id,
        exercise_name=payload.exercise_name,
        input_unit=payload.input_unit,
        load_mode=payload.load_mode or (machine.get("load_mode") if machine else None),
        include_start_weight=payload.include_start_weight,
        bilateral=payload.bilateral,
        sets_raw=[s.model_dump() for s in payload.sets],
        day_key="external",
        logged_at=payload.logged_at,
        duration_mins=payload.duration_mins,
        cardio_metrics=payload.cardio_metrics,
        notes=payload.notes,
        source=payload.source,
    )

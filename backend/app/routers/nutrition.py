"""Profile, deterministic clinical nutrition plan, and 30-day daily metrics router."""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, Iterable, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.auth import AuthenticatedUser, get_current_user
from app.core.config import Settings, get_settings
from app.core.database import NutrivaRepository, get_repo, ist_date_str, now_utc_iso, today_ist
from app.schemas.nutrition import (
    DailyMetricUpsertRequest,
    NutritionPlanRequest,
    NutritionPlanResponse,
    ProfileUpdateRequest,
    RecipeRequest,
)
from app.services.calculator import (
    compute_daily_targets,
    compute_rolling_weight_history,
)
from app.services.guardrails import normalize_medical_flags
from app.services.habit_memory import daily_water_target_l
from app.services.meal_plan import build_meal_plan
from app.services.recipes import suggest_recipes

router = APIRouter(prefix="/api/nutrition", tags=["nutrition"])


SCAN_MAX_AGE_DAYS = 180


def latest_body_fat_percent(repo: NutrivaRepository, user_id: str) -> Optional[float]:
    """Body fat % from the newest body-composition scan, if it is recent enough to trust."""
    scans = repo.list_bci_scans(user_id, limit=1)
    if not scans or scans[0].get("pbf_percent") is None:
        return None
    try:
        scanned = date.fromisoformat(str(scans[0].get("scan_date"))[:10])
    except ValueError:
        return None
    if (today_ist() - scanned).days > SCAN_MAX_AGE_DAYS:
        return None
    return float(scans[0]["pbf_percent"])


def targets_for_profile(
    profile: Dict[str, Any],
    body_fat_percent: Optional[float],
    custom_calorie_override: Optional[int] = None,
) -> Dict[str, Any]:
    """Deterministic targets from stored profile fields plus the latest scan."""
    return compute_daily_targets(
        weight_kg=float(profile["current_weight_kg"]),
        verified_height_cm=float(profile["verified_height_cm"]),
        age=int(profile["age"]),
        gender=str(profile["gender"]),
        activity_level=str(profile["activity_level"]),
        goal_type=str(profile["goal_type"]),
        target_weight_kg=profile.get("target_weight_kg"),
        goal_date=profile.get("goal_date"),
        medical_flags=profile.get("medical_flags"),
        custom_calorie_override=custom_calorie_override,
        body_fat_percent=body_fat_percent,
    )


TARGET_FIELDS = (
    "daily_calorie_target",
    "daily_protein_target_g",
    "daily_carbs_target_g",
    "daily_fat_target_g",
    "daily_steps_target",
)


def computed_summary(targets: Dict[str, Any]) -> Dict[str, Any]:
    keys = (
        "true_bmi", "bmr", "tdee", "bmr_method", "lean_mass_kg", "body_fat_percent",
        "allow_creatine", "doctor_clearance_required", "eating_order", "post_meal_walk_mins",
        "warnings", "directives", "medication_rule",
    )
    return {k: targets.get(k) for k in keys}


@router.get("/profile")
def get_profile(
    user: AuthenticatedUser = Depends(get_current_user),
    repo: NutrivaRepository = Depends(get_repo),
) -> Dict[str, Any]:
    """Return user profile with deterministic BMI/BMR/TDEE and active clinical guardrails."""
    profile = repo.ensure_profile(user.user_id, user.email)
    targets = targets_for_profile(profile, latest_body_fat_percent(repo, user.user_id))
    return {**profile, "computed": computed_summary(targets)}


@router.put("/profile")
def update_profile(
    payload: ProfileUpdateRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    repo: NutrivaRepository = Depends(get_repo),
) -> Dict[str, Any]:
    """Update profile fields and enforce clinical guardrails on targets."""
    updates = payload.model_dump(exclude_none=True)
    if "medical_flags" in updates and isinstance(updates["medical_flags"], dict):
        updates["medical_flags"] = normalize_medical_flags(updates["medical_flags"])

    updated = repo.update_profile(user.user_id, updates)

    biometric_keys = {
        "gender",
        "age",
        "verified_height_cm",
        "current_weight_kg",
        "target_weight_kg",
        "goal_date",
        "goal_type",
        "activity_level",
        "medical_flags",
    }
    macro_keys = {
        "daily_calorie_target",
        "daily_protein_target_g",
        "daily_carbs_target_g",
        "daily_fat_target_g",
    }

    # Recompute deterministic targets when biometrics/medical flags change without manual macro overrides
    body_fat = latest_body_fat_percent(repo, user.user_id)
    if (biometric_keys & set(updates.keys())) and not (macro_keys & set(updates.keys())):
        targets = targets_for_profile(updated, body_fat)
        updated = repo.update_profile(user.user_id, {k: targets[k] for k in TARGET_FIELDS})
    else:
        targets = targets_for_profile(updated, body_fat, custom_calorie_override=updated.get("daily_calorie_target"))

    return {**updated, "computed": computed_summary(targets)}


@router.post("/plan", response_model=NutritionPlanResponse)
def compute_and_save_plan(
    payload: Optional[NutritionPlanRequest] = None,
    user: AuthenticatedUser = Depends(get_current_user),
    repo: NutrivaRepository = Depends(get_repo),
) -> NutritionPlanResponse:
    """Recompute and persist deterministic daily calorie/macro targets with medical guardrails."""
    profile = repo.ensure_profile(user.user_id, user.email)
    req = payload or NutritionPlanRequest()

    weight_kg = req.weight_kg if req.weight_kg is not None else float(profile["current_weight_kg"])
    verified_height_cm = (
        req.verified_height_cm
        if req.verified_height_cm is not None
        else float(profile["verified_height_cm"])
    )
    age = req.age if req.age is not None else int(profile["age"])
    gender = req.gender if req.gender is not None else str(profile["gender"])
    activity_level = req.activity_level if req.activity_level is not None else str(profile["activity_level"])
    goal_type = req.goal_type if req.goal_type is not None else str(profile["goal_type"])
    target_weight_kg = req.target_weight_kg if req.target_weight_kg is not None else profile.get("target_weight_kg")
    goal_date = req.goal_date if req.goal_date is not None else profile.get("goal_date")
    medical_flags = (
        req.medical_flags.model_dump()
        if req.medical_flags is not None
        else profile.get("medical_flags")
    )

    plan = compute_daily_targets(
        weight_kg=weight_kg,
        verified_height_cm=verified_height_cm,
        age=age,
        gender=gender,
        activity_level=activity_level,
        goal_type=goal_type,
        target_weight_kg=target_weight_kg,
        goal_date=goal_date,
        medical_flags=medical_flags,
        custom_calorie_override=req.custom_calorie_override,
        body_fat_percent=latest_body_fat_percent(repo, user.user_id),
    )

    profile_updates: Dict[str, Any] = {
        "current_weight_kg": weight_kg,
        "verified_height_cm": verified_height_cm,
        "age": age,
        "gender": gender,
        "activity_level": activity_level,
        "goal_type": goal_type,
        "target_weight_kg": target_weight_kg,
        "goal_date": goal_date,
        "medical_flags": normalize_medical_flags(medical_flags),
        "daily_calorie_target": plan["daily_calorie_target"],
        "daily_protein_target_g": plan["daily_protein_target_g"],
        "daily_carbs_target_g": plan["daily_carbs_target_g"],
        "daily_fat_target_g": plan["daily_fat_target_g"],
        "daily_steps_target": plan["daily_steps_target"],
    }
    if not profile.get("onboarded_at"):
        profile_updates["onboarded_at"] = now_utc_iso()
    saved_profile = repo.update_profile(user.user_id, profile_updates)
    return NutritionPlanResponse(**plan, profile=saved_profile)


def activity_streak(active_dates: Iterable[str], today: date) -> int:
    """Consecutive active days ending today; an empty today doesn't break yesterday's run."""
    active = set(active_dates)
    day = today if today.isoformat() in active else today - timedelta(days=1)
    count = 0
    while day.isoformat() in active:
        count += 1
        day -= timedelta(days=1)
    return count


@router.get("/daily-metrics")
def get_daily_metrics(
    days: int = Query(default=30, ge=1, le=90),
    user: AuthenticatedUser = Depends(get_current_user),
    repo: NutrivaRepository = Depends(get_repo),
) -> Dict[str, Any]:
    """Return today's metrics and 30-day rolling weight history with Python 7-day moving average."""
    profile = repo.ensure_profile(user.user_id, user.email)
    flags = normalize_medical_flags(profile.get("medical_flags"))
    rows = repo.list_daily_metrics(user.user_id, limit=days)
    history = compute_rolling_weight_history(rows, window_days=7)

    today_str = today_ist().isoformat()
    today_row = next((r for r in history if r.get("metric_date") == today_str), None)
    if today_row is None:
        today_row = {
            "user_id": user.user_id,
            "metric_date": today_str,
            "morning_weight_kg": None,
            "water_liters": 0.0,
            "steps": 0,
            "sleep_hours": None,
            "resting_hr": None,
            "active_calories": 0,
            "creatine_taken": False,
            "fitbit_synced_at": None,
            "weight_7d_avg_kg": next(
                (r["weight_7d_avg_kg"] for r in reversed(history) if r.get("weight_7d_avg_kg") is not None),
                None,
            ),
        }

    latest_avg = next(
        (r["weight_7d_avg_kg"] for r in reversed(history) if r.get("weight_7d_avg_kg") is not None),
        None,
    )

    since_iso = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()
    meal_counts: Dict[str, int] = {}
    for meal in repo.list_meal_logs(user.user_id, since_iso=since_iso, limit=500):
        key = ist_date_str(meal.get("logged_at") or "")
        if key:
            meal_counts[key] = meal_counts.get(key, 0) + 1
    trained_dates = sorted(
        {d for d in (ist_date_str(w.get("logged_at") or "") for w in repo.list_workout_logs(user.user_id, since_iso=since_iso, limit=1000)) if d}
    )
    active_dates = set(meal_counts) | set(trained_dates) | {
        r["metric_date"]
        for r in history
        if (r.get("steps") or 0) > 0 or (r.get("water_liters") or 0) > 0 or r.get("morning_weight_kg") is not None
    }

    return {
        "today": today_row,
        "history": history,
        "latest_weight_7d_avg_kg": latest_avg,
        "allow_creatine": not flags["kidney_issue"],
        "daily_steps_target": int(profile.get("daily_steps_target") or 9000),
        "water_target_l": daily_water_target_l(float(profile.get("current_weight_kg") or 70)),
        "meal_counts": meal_counts,
        "trained_dates": trained_dates,
        "streak_days": activity_streak(active_dates, today_ist()),
    }


@router.post("/daily-metrics")
def upsert_daily_metrics(
    payload: DailyMetricUpsertRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    repo: NutrivaRepository = Depends(get_repo),
) -> Dict[str, Any]:
    """Log or update weight, water, steps, sleep, resting HR, or creatine for a date."""
    profile = repo.ensure_profile(user.user_id, user.email)
    flags = normalize_medical_flags(profile.get("medical_flags"))

    metric_date = payload.metric_date or today_ist().isoformat()
    try:
        date.fromisoformat(metric_date)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="metric_date must be YYYY-MM-DD",
        ) from exc

    if payload.creatine_taken is True and flags["kidney_issue"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Creatine supplementation is disabled while kidney_issue medical guardrail is active.",
        )

    existing = repo.get_daily_metric(user.user_id, metric_date)
    updates = payload.model_dump(exclude_none=True, exclude={"metric_date", "water_delta_liters"})

    if payload.water_delta_liters is not None:
        base_water = float(
            updates.get("water_liters")
            if "water_liters" in updates
            else (existing.get("water_liters", 0.0) if existing else 0.0)
        )
        updates["water_liters"] = max(0.0, round(base_water + payload.water_delta_liters, 2))

    saved = repo.upsert_daily_metrics(user.user_id, metric_date, updates)

    if payload.morning_weight_kg is not None and metric_date == today_ist().isoformat():
        repo.update_profile(user.user_id, {"current_weight_kg": payload.morning_weight_kg})

    rows = repo.list_daily_metrics(user.user_id, limit=30)
    history = compute_rolling_weight_history(rows, window_days=7)
    enriched_saved = next((r for r in history if r.get("metric_date") == metric_date), saved)

    return {
        "metric": enriched_saved,
        "history": history,
        "latest_weight_7d_avg_kg": enriched_saved.get("weight_7d_avg_kg"),
        "allow_creatine": not flags["kidney_issue"],
    }


@router.get("/meal-plan")
def get_meal_plan(
    user: AuthenticatedUser = Depends(get_current_user),
    repo: NutrivaRepository = Depends(get_repo),
) -> Dict[str, Any]:
    """One-day meal plan for the user's diet type, sized to their saved targets."""
    profile = repo.ensure_profile(user.user_id, user.email)
    targets = targets_for_profile(profile, latest_body_fat_percent(repo, user.user_id))
    return build_meal_plan(
        diet_type=str(profile.get("diet_type") or "veg"),
        calories=int(profile["daily_calorie_target"]),
        protein_g=int(profile["daily_protein_target_g"]),
        carbs_g=int(profile["daily_carbs_target_g"]),
        fat_g=int(profile["daily_fat_target_g"]),
        weight_kg=float(profile["current_weight_kg"]),
        allow_supplements=bool(targets["allow_creatine"]),
        basis={k: targets.get(k) for k in ("bmr", "tdee", "bmr_method", "lean_mass_kg", "body_fat_percent")},
    )


@router.post("/recipes")
async def recipes_from_pantry(
    payload: RecipeRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
    repo: NutrivaRepository = Depends(get_repo),
) -> Dict[str, Any]:
    """Step-by-step recipes from what the user has, for their diet and what's left of today's targets."""
    profile = repo.ensure_profile(user.user_id, user.email)
    today_str = today_ist().isoformat()
    eaten = [
        m
        for m in repo.list_meal_logs(user.user_id, limit=100)
        if m.get("user_confirmed", True) and ist_date_str(str(m.get("logged_at", ""))) == today_str
    ]
    kcal_left = int(profile["daily_calorie_target"]) - sum(int(m.get("total_calories") or 0) for m in eaten)
    protein_left = int(profile["daily_protein_target_g"]) - int(sum(float(m.get("total_protein_g") or 0) for m in eaten))
    return await suggest_recipes(
        repo=repo,
        user_id=user.user_id,
        ingredients_text=payload.ingredients,
        diet_type=str(profile.get("diet_type") or "veg"),
        remaining_kcal=max(0, kcal_left),
        remaining_protein_g=max(0, protein_left),
        medical_flags=normalize_medical_flags(profile.get("medical_flags")),
        language=str(profile.get("preferred_language") or "en"),
        settings=settings,
    )

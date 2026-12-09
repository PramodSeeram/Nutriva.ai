"""IFCT food lookup, meal analysis, and meal logging router."""

from __future__ import annotations

import inspect
from datetime import datetime, timezone
from typing import Any, Dict, List

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.auth import AuthenticatedUser, get_current_user
from app.core.config import Settings, get_settings
from app.core.database import IST, NutrivaRepository, get_repo, today_ist
from app.schemas.meal import (
    MealAnalyzeRequest,
    MealAnalyzeResponse,
    MealConfirmRequest,
    MealGuardrailSummary,
)
from app.services.calculator import (
    calculate_meal_totals,
    match_foods_deterministic,
    search_indian_foods,
)
from app.services.guardrails import evaluate_meal_guardrails

router = APIRouter(prefix="/api/meals", tags=["meals"])


def _parse_iso_ist_date(raw_iso: str) -> str:
    try:
        dt = datetime.fromisoformat(raw_iso.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(IST).date().isoformat()
    except ValueError:
        return raw_iso[:10]


@router.get("/foods")
def list_indian_foods(
    q: str = Query(default="", max_length=100),
    limit: int = Query(default=50, ge=1, le=100),
    user: AuthenticatedUser = Depends(get_current_user),
) -> Dict[str, Any]:
    """Search verified NIN/IFCT Indian, South Indian, and Hyderabadi foods."""
    foods = search_indian_foods(query=q, limit=limit)
    return {"foods": foods, "count": len(foods)}


@router.post("/analyze", response_model=MealAnalyzeResponse)
async def analyze_meal(
    payload: MealAnalyzeRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
    repo: NutrivaRepository = Depends(get_repo),
) -> MealAnalyzeResponse:
    """Analyze meal via Azure OpenAI (when configured) or deterministic IFCT matcher + oil math."""
    profile = repo.ensure_profile(user.user_id, user.email)
    preferred_language = str(profile.get("preferred_language") or "en")
    medical_flags = profile.get("medical_flags")

    ai_confidence = "high"
    clarifying_question = None
    matched_items: List[Dict[str, Any]] = []

    if payload.selected_items:
        matched_items = [item.model_dump() for item in payload.selected_items]
    else:
        text_input = (payload.description or payload.voice_transcript or "").strip()
        if not text_input and not payload.image_base64:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Provide selected_items, description, voice_transcript, or image_base64.",
            )

        ai_handled = False
        try:
            from app.services.azure_openai import analyze_meal_with_ai  # type: ignore

            result = analyze_meal_with_ai(
                description=text_input,
                image_base64=payload.image_base64,
                preferred_language=preferred_language,
                user_id=user.user_id,
                repo=repo,
                settings=settings,
            )
            if inspect.isawaitable(result):
                result = await result
            if isinstance(result, dict):
                matched_items = result.get("items", [])
                ai_confidence = str(result.get("confidence", result.get("ai_confidence", "high")))
                clarifying_question = result.get("clarifying_question")
                ai_handled = True
        except ImportError:
            ai_handled = False

        if not ai_handled:
            if payload.image_base64 and not text_input:
                ai_confidence = "low"
                clarifying_question = (
                    "Image received without Azure Vision configured; please select items from the IFCT food list or type what is on the plate."
                )
            else:
                det = match_foods_deterministic(text_input)
                matched_items = det["items"]
                ai_confidence = det["confidence"]
                clarifying_question = det["clarifying_question"]

    totals = calculate_meal_totals(
        matched_items,
        oil_level=payload.oil_level,
        oil_tsp=payload.oil_tsp,
        portion_multiplier=payload.portion_multiplier,
    )
    guardrails = evaluate_meal_guardrails(
        totals["items"],
        medical_flags=medical_flags,
        total_sodium_mg=totals["total_sodium_mg"],
    )

    return MealAnalyzeResponse(
        meal_slot=payload.meal_slot,
        items=totals["items"],
        oil_level=totals["oil_level"],
        oil_tsp=totals["oil_tsp"],
        oil_calories=totals["oil_calories"],
        oil_fat_g=totals["oil_fat_g"],
        total_calories=totals["total_calories"],
        total_protein_g=totals["total_protein_g"],
        total_carbs_g=totals["total_carbs_g"],
        total_fat_g=totals["total_fat_g"],
        total_fiber_g=totals["total_fiber_g"],
        total_sodium_mg=totals["total_sodium_mg"],
        ai_confidence=ai_confidence if ai_confidence in ("high", "medium", "low") else "medium",
        clarifying_question=clarifying_question,
        guardrails=MealGuardrailSummary(**guardrails),
    )


@router.post("/confirm")
def confirm_meal(
    payload: MealConfirmRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    repo: NutrivaRepository = Depends(get_repo),
) -> Dict[str, Any]:
    """Deterministically recompute meal + oil macros and persist confirmed meal log."""
    profile = repo.ensure_profile(user.user_id, user.email)
    raw_items = [item.model_dump() for item in payload.items]

    totals = calculate_meal_totals(
        raw_items,
        oil_level=payload.oil_level,
        oil_tsp=payload.oil_tsp,
        portion_multiplier=payload.portion_multiplier,
    )
    guardrails = evaluate_meal_guardrails(
        totals["items"],
        medical_flags=profile.get("medical_flags"),
        total_sodium_mg=totals["total_sodium_mg"],
    )

    saved = repo.create_meal_log(
        user.user_id,
        {
            "logged_at": payload.logged_at,
            "meal_slot": payload.meal_slot,
            "photo_url": payload.photo_url,
            "voice_transcript": payload.voice_transcript,
            "items": totals["items"],
            "oil_level": totals["oil_level"],
            "oil_tsp": totals["oil_tsp"],
            "total_calories": totals["total_calories"],
            "total_protein_g": totals["total_protein_g"],
            "total_carbs_g": totals["total_carbs_g"],
            "total_fat_g": totals["total_fat_g"],
            "ai_confidence": payload.ai_confidence,
            "user_confirmed": True,
        },
    )

    return {
        "meal": saved,
        "guardrails": guardrails,
    }


@router.get("/today")
def get_today_meals(
    user: AuthenticatedUser = Depends(get_current_user),
    repo: NutrivaRepository = Depends(get_repo),
) -> Dict[str, Any]:
    """Return all confirmed meals logged today (IST) with deterministic daily totals and remaining macros."""
    profile = repo.ensure_profile(user.user_id, user.email)
    today_str = today_ist().isoformat()

    all_recent = repo.list_meal_logs(user.user_id, limit=100)
    today_meals = [
        m
        for m in all_recent
        if m.get("user_confirmed", True) and _parse_iso_ist_date(str(m.get("logged_at", ""))) == today_str
    ]

    consumed_calories = sum(int(m.get("total_calories") or 0) for m in today_meals)
    consumed_protein = round(sum(float(m.get("total_protein_g") or 0) for m in today_meals), 1)
    consumed_carbs = round(sum(float(m.get("total_carbs_g") or 0) for m in today_meals), 1)
    consumed_fat = round(sum(float(m.get("total_fat_g") or 0) for m in today_meals), 1)

    all_items = [it for m in today_meals for it in (m.get("items") or [])]
    guardrails = evaluate_meal_guardrails(
        all_items,
        medical_flags=profile.get("medical_flags"),
    )

    target_cal = int(profile.get("daily_calorie_target") or 2100)
    target_pro = int(profile.get("daily_protein_target_g") or 150)
    target_carb = int(profile.get("daily_carbs_target_g") or 210)
    target_fat = int(profile.get("daily_fat_target_g") or 65)

    return {
        "date": today_str,
        "meals": today_meals,
        "totals": {
            "calories": consumed_calories,
            "protein_g": consumed_protein,
            "carbs_g": consumed_carbs,
            "fat_g": consumed_fat,
        },
        "targets": {
            "calories": target_cal,
            "protein_g": target_pro,
            "carbs_g": target_carb,
            "fat_g": target_fat,
        },
        "remaining": {
            "calories": max(0, target_cal - consumed_calories),
            "protein_g": round(max(0.0, target_pro - consumed_protein), 1),
            "carbs_g": round(max(0.0, target_carb - consumed_carbs), 1),
            "fat_g": round(max(0.0, target_fat - consumed_fat), 1),
        },
        "guardrails": guardrails,
    }

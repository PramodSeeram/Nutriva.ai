"""Voice STT/TTS, bilingual Telugu/English/Tenglish coach chat, and 1-tap action confirmation."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status

from app.core.auth import AuthenticatedUser, get_current_user
from app.core.config import Settings, get_settings
from app.core.database import IST, NutrivaRepository, today_ist
from app.schemas.voice import (
    VoiceChatRequest,
    VoiceChatResponse,
    VoiceConfirmActionRequest,
    VoicePendingAction,
)
from app.services.azure_openai import coach_voice_with_ai
from app.services.azure_speech import synthesize_speech_base64, transcribe_audio_bytes
from app.services.calculator import calculate_meal_totals
from app.services.guardrails import UNIVERSAL_MEDICATION_RULE, evaluate_meal_guardrails
from app.services.workout_tracker import (
    get_machine_map,
    process_workout_sets,
    resolve_machine_start_kg,
)

router = APIRouter(prefix="/api/voice", tags=["voice"])


def get_repo(settings: Settings = Depends(get_settings)) -> NutrivaRepository:
    """Provide repository bound to active settings."""
    return NutrivaRepository(settings=settings)


def _today_ist_date_str(iso_ts: str) -> str:
    try:
        dt = datetime.fromisoformat(iso_ts.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(IST).date().isoformat()
    except ValueError:
        return iso_ts[:10]


def _build_live_daily_context(repo: NutrivaRepository, user_id: str, profile: Dict[str, Any]) -> Dict[str, Any]:
    today_str = today_ist().isoformat()
    meals = repo.list_meal_logs(user_id, limit=50)
    today_meals = [
        m
        for m in meals
        if m.get("user_confirmed", True) and _today_ist_date_str(str(m.get("logged_at", ""))) == today_str
    ]
    calories_consumed = sum(int(m.get("total_calories") or 0) for m in today_meals)
    protein_consumed = round(sum(float(m.get("total_protein_g") or 0) for m in today_meals), 1)
    cal_target = int(profile.get("daily_calorie_target") or 2100)
    pro_target = int(profile.get("daily_protein_target_g") or 150)

    metric = repo.get_daily_metric(user_id, today_str) or {}
    memory = repo.get_coach_memory(user_id)
    return {
        "date_ist": today_str,
        "calories_target": cal_target,
        "calories_consumed": calories_consumed,
        "calories_remaining": max(0, cal_target - calories_consumed),
        "protein_target_g": pro_target,
        "protein_consumed_g": protein_consumed,
        "protein_remaining_g": round(max(0.0, pro_target - protein_consumed), 1),
        "steps_today": int(metric.get("steps") or 0),
        "water_liters_today": float(metric.get("water_liters") or 0.0),
        "sleep_hours_today": metric.get("sleep_hours"),
        "medical_flags": profile.get("medical_flags") or {},
        "habit_summary": memory.get("habit_summary") or "",
    }


@router.post("/stt")
async def voice_speech_to_text(
    audio: Optional[UploadFile] = File(default=None),
    language: str = Form(default="en"),
    user: AuthenticatedUser = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
) -> Dict[str, Any]:
    """Transcribe uploaded audio using Azure Speech (te-IN + en-IN) or signal browser fallback."""
    _ = user
    audio_bytes = await audio.read() if audio is not None else b""
    return transcribe_audio_bytes(
        audio_bytes=audio_bytes,
        language_hint=language,
        settings=settings,
    )


@router.post("/chat", response_model=VoiceChatResponse)
async def voice_coach_chat(
    payload: VoiceChatRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
    repo: NutrivaRepository = Depends(get_repo),
) -> VoiceChatResponse:
    """Process bilingual Telugu/English/Tenglish message with live daily context and optional TTS."""
    profile = repo.ensure_profile(user.user_id, user.email)
    lang = payload.language or str(profile.get("preferred_language") or "en")
    if lang not in ("en", "te", "tenglish"):
        lang = "en"

    daily_ctx = _build_live_daily_context(repo, user.user_id, profile)
    result = await coach_voice_with_ai(
        repo=repo,
        user_id=user.user_id,
        message=payload.message,
        preferred_language=lang,
        daily_context=daily_ctx,
        settings=settings,
    )

    audio_base64: Optional[str] = None
    audio_mime_type: Optional[str] = None
    speech_configured = settings.azure_speech_configured
    if payload.include_tts and result.get("reply_text"):
        voice_gender = "male" if str(profile.get("gender", "")).lower() == "male" else "female"
        tts = synthesize_speech_base64(
            text=str(result["reply_text"]),
            language=lang,
            voice_gender=voice_gender,
            settings=settings,
        )
        audio_base64 = tts.get("audio_base64")
        audio_mime_type = tts.get("audio_mime_type")
        speech_configured = bool(tts.get("speech_configured"))

    pending_raw = result.get("pending_action")
    pending_model = VoicePendingAction(**pending_raw) if isinstance(pending_raw, dict) else None

    guardrail_notes: List[str] = [UNIVERSAL_MEDICATION_RULE]
    flags = profile.get("medical_flags") or {}
    if flags.get("diabetes"):
        guardrail_notes.append("Diabetes mode: prioritize salad -> protein -> carbs and 15-min post-meal walk.")
    if flags.get("high_bp"):
        guardrail_notes.append("High BP mode: watch sodium >= 400 mg, pickles, and papad.")
    if flags.get("kidney_issue"):
        guardrail_notes.append("Kidney mode: strict protein ceiling active; no creatine.")

    return VoiceChatResponse(
        reply_text=str(result["reply_text"]),
        language=lang,  # type: ignore[arg-type]
        audio_base64=audio_base64,
        audio_mime_type=audio_mime_type,
        speech_configured=speech_configured,
        pending_action=pending_model,
        ai_quota=result.get("quota"),
        guardrail_notes=guardrail_notes,
    )


@router.post("/confirm-action")
def confirm_voice_action(
    payload: VoiceConfirmActionRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    repo: NutrivaRepository = Depends(get_repo),
) -> Dict[str, Any]:
    """Persist a user-confirmed voice-parsed meal, workout, water, or weight entry."""
    profile = repo.ensure_profile(user.user_id, user.email)
    data = payload.payload

    if payload.action_type == "log_meal":
        items = data.get("items") or []
        if not items:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="No meal items to confirm.")
        oil_level = str(data.get("oil_level") or "low")
        oil_tsp = data.get("oil_tsp")
        totals = calculate_meal_totals(items, oil_level=oil_level, oil_tsp=oil_tsp)
        evaluate_meal_guardrails(totals["items"], medical_flags=profile.get("medical_flags"), total_sodium_mg=totals["total_sodium_mg"])
        saved = repo.create_meal_log(
            user.user_id,
            {
                "meal_slot": data.get("meal_slot", "lunch"),
                "voice_transcript": data.get("voice_transcript"),
                "items": totals["items"],
                "oil_level": totals["oil_level"],
                "oil_tsp": totals["oil_tsp"],
                "total_calories": totals["total_calories"],
                "total_protein_g": totals["total_protein_g"],
                "total_carbs_g": totals["total_carbs_g"],
                "total_fat_g": totals["total_fat_g"],
                "ai_confidence": "high",
                "user_confirmed": True,
            },
        )
        return {"status": "confirmed", "message": "Meal logged successfully.", "record": saved}

    if payload.action_type == "log_workout":
        machine_id = str(data.get("machine_id") or "")
        sets_raw = data.get("sets") or []
        if not machine_id or not sets_raw:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Missing machine_id or sets.")
        machine = get_machine_map().get(machine_id)
        load_mode = str(data.get("load_mode") or (machine.get("load_mode") if machine else "total_added"))
        start_kg = resolve_machine_start_kg(machine)
        prior_logs = repo.list_workout_logs(user.user_id, machine_id=machine_id, limit=500)
        processed = process_workout_sets(
            sets=sets_raw,
            load_mode=load_mode,
            include_start_weight=bool(data.get("include_start_weight", True)),
            start_weight_kg=start_kg,
            user_current_weight_kg=float(profile.get("current_weight_kg") or 0.0),
            prior_logs=prior_logs,
        )
        saved = repo.create_workout_log(
            user.user_id,
            {
                "day_key": "adhoc",
                "machine_id": machine_id,
                "exercise_name": str(data.get("exercise_name") or (machine.get("name") if machine else machine_id)),
                "input_unit": str(data.get("input_unit") or "kg"),
                "load_mode": load_mode,
                "include_start_weight": bool(data.get("include_start_weight", True)),
                "sets": processed["sets"],
                "total_working_sets": processed["total_working_sets"],
                "total_volume_kg": processed["total_volume_kg"],
                "best_set_weight_kg": processed["best_set_weight_kg"],
                "estimated_1rm_kg": processed["estimated_1rm_kg"],
                "source": "voice",
            },
        )
        return {"status": "confirmed", "message": "Workout session logged.", "record": saved}

    today_str = today_ist().isoformat()
    existing = repo.get_daily_metric(user.user_id, today_str) or {}
    if payload.action_type == "log_water":
        add_l = float(data.get("add_water_liters") or 0.0)
        new_water = round(float(existing.get("water_liters") or 0.0) + add_l, 2)
        saved = repo.upsert_daily_metrics(user.user_id, today_str, {"water_liters": new_water})
        return {"status": "confirmed", "message": f"Water updated to {new_water} L.", "record": saved}

    weight_kg = float(data.get("morning_weight_kg") or 0.0)
    if weight_kg <= 0:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Invalid morning_weight_kg.")
    saved = repo.upsert_daily_metrics(user.user_id, today_str, {"morning_weight_kg": weight_kg})
    repo.update_profile(user.user_id, {"current_weight_kg": weight_kg})
    return {"status": "confirmed", "message": f"Morning weight {weight_kg} kg logged.", "record": saved}

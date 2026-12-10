"""ACCUNIQ BC380 OCR analysis, deterministic verified_height_cm override, and scan history router."""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, status

from app.core.auth import AuthenticatedUser, get_current_user
from app.routers.nutrition import TARGET_FIELDS, targets_for_profile
from app.core.config import Settings, get_settings
from app.core.database import NutrivaRepository, today_ist
from app.schemas.scan import AccuniqAnalyzeRequest, AccuniqSaveRequest
from app.services.azure_openai import extract_accuniq_scan_with_ai
from app.services.calculator import compute_mifflin_st_jeor_bmr, compute_true_bmi

router = APIRouter(prefix="/api/scans", tags=["scans"])

HEIGHT_DISCREPANCY_THRESHOLD_CM = 1.5


def get_repo(settings: Settings = Depends(get_settings)) -> NutrivaRepository:
    """Provide repository bound to active settings."""
    return NutrivaRepository(settings=settings)


def _apply_verified_height_override(
    raw_scan: Dict[str, Any],
    profile: Dict[str, Any],
) -> Dict[str, Any]:
    """Deterministically override scanned height with verified_height_cm and recompute BMI/BMR."""
    verified_height_cm = float(profile["verified_height_cm"])
    weight_kg = float(raw_scan["weight_kg"])
    pbf_percent = float(raw_scan["pbf_percent"])
    age = int(profile.get("age") or 23)
    gender = str(profile.get("gender") or "male")

    scanned_height = raw_scan.get("scanned_height_cm")
    discrepancy_cm: Optional[float] = None
    discrepancy_detected = False
    if scanned_height is not None:
        discrepancy_cm = round(abs(float(scanned_height) - verified_height_cm), 2)
        discrepancy_detected = discrepancy_cm > HEIGHT_DISCREPANCY_THRESHOLD_CM

    adjusted_bmi = compute_true_bmi(weight_kg, verified_height_cm)
    adjusted_bmr = compute_mifflin_st_jeor_bmr(weight_kg, verified_height_cm, age, gender)

    scan_bmi = raw_scan.get("scan_bmi")
    if scan_bmi is None and scanned_height:
        scan_bmi = compute_true_bmi(weight_kg, float(scanned_height))

    body_fat_mass_kg = raw_scan.get("body_fat_mass_kg")
    if body_fat_mass_kg is None:
        body_fat_mass_kg = round(weight_kg * pbf_percent / 100.0, 2)

    fat_free_mass_kg = raw_scan.get("fat_free_mass_kg")
    if fat_free_mass_kg is None:
        fat_free_mass_kg = round(weight_kg - float(body_fat_mass_kg), 2)

    return {
        **raw_scan,
        "scan_date": raw_scan.get("scan_date") or today_ist().isoformat(),
        "machine_model": raw_scan.get("machine_model") or "ACCUNIQ BC380",
        "verified_height_cm": verified_height_cm,
        "height_discrepancy_detected": discrepancy_detected,
        "height_discrepancy_cm": discrepancy_cm,
        "body_fat_mass_kg": float(body_fat_mass_kg),
        "fat_free_mass_kg": float(fat_free_mass_kg),
        "scan_bmi": scan_bmi,
        "adjusted_bmi": adjusted_bmi,
        "adjusted_bmr": adjusted_bmr,
        "segmental_data": raw_scan.get("segmental_data") or {},
    }


@router.post("/accuniq")
async def analyze_accuniq_scan(
    payload: AccuniqAnalyzeRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
    repo: NutrivaRepository = Depends(get_repo),
) -> Dict[str, Any]:
    """Parse ACCUNIQ BC380 image via gpt-4o Vision OCR (or validate structured fields) with height override."""
    profile = repo.ensure_profile(user.user_id, user.email)
    lang = str(profile.get("preferred_language") or "en")

    if payload.image_base64:
        extracted = await extract_accuniq_scan_with_ai(
            repo=repo,
            user_id=user.user_id,
            image_base64=payload.image_base64,
            preferred_language=lang,
            settings=settings,
        )
        enriched = _apply_verified_height_override(extracted, profile)
        enriched.setdefault("id", "preview")
        return enriched

    if payload.weight_kg is None or payload.smm_kg is None or payload.pbf_percent is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Provide image_base64 or structured weight_kg, smm_kg, and pbf_percent values.",
        )

    enriched = _apply_verified_height_override(payload.model_dump(exclude={"image_base64"}), profile)
    enriched.setdefault("id", "preview")
    return enriched


@router.post("/save", status_code=status.HTTP_201_CREATED)
def save_accuniq_scan(
    payload: AccuniqSaveRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    repo: NutrivaRepository = Depends(get_repo),
) -> Dict[str, Any]:
    """Recompute deterministic height overrides and persist verified ACCUNIQ BC380 scan."""
    profile = repo.ensure_profile(user.user_id, user.email)
    enriched = _apply_verified_height_override(payload.model_dump(), profile)
    saved = repo.create_bci_scan(user.user_id, enriched)
    updated = repo.update_profile(user.user_id, {"current_weight_kg": float(enriched["weight_kg"])})
    # A new scan changes lean mass, so the plan follows it. Calories tuned by the adaptive
    # TDEE job come from real weight trends and beat any formula, so those stay.
    tuned = bool(repo.get_coach_memory(user.user_id).get("last_calorie_adjustment_at"))
    targets = targets_for_profile(
        updated,
        float(enriched["pbf_percent"]),
        custom_calorie_override=int(updated["daily_calorie_target"]) if tuned else None,
    )
    updated = repo.update_profile(user.user_id, {k: targets[k] for k in TARGET_FIELDS})
    return {
        **saved,
        "plan": {k: updated[k] for k in TARGET_FIELDS} | {"bmr": targets["bmr"], "lean_mass_kg": targets["lean_mass_kg"]},
        "verified_height_cm": enriched["verified_height_cm"],
        "height_discrepancy_detected": enriched["height_discrepancy_detected"],
        "height_discrepancy_cm": enriched["height_discrepancy_cm"],
    }


@router.get("/history")
def get_scan_history(
    user: AuthenticatedUser = Depends(get_current_user),
    repo: NutrivaRepository = Depends(get_repo),
) -> List[Dict[str, Any]]:
    """Return user's chronological ACCUNIQ BC380 scans with height discrepancy metadata."""
    profile = repo.ensure_profile(user.user_id, user.email)
    verified_height_cm = float(profile["verified_height_cm"])
    scans = repo.list_bci_scans(user.user_id, limit=50)
    enriched: List[Dict[str, Any]] = []
    for s in scans:
        scanned_h = s.get("scanned_height_cm")
        disc_cm = round(abs(float(scanned_h) - verified_height_cm), 2) if scanned_h is not None else None
        enriched.append(
            {
                **s,
                "verified_height_cm": verified_height_cm,
                "height_discrepancy_cm": disc_cm,
                "height_discrepancy_detected": bool(disc_cm is not None and disc_cm > HEIGHT_DISCREPANCY_THRESHOLD_CM),
            }
        )
    return enriched

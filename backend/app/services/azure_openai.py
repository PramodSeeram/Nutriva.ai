"""Azure OpenAI (gpt-4o-mini + gpt-4o) service with deterministic IFCT local fallback."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any, Dict, List, Literal, Optional

from fastapi import HTTPException, status
from openai import AsyncAzureOpenAI
from pydantic import BaseModel, Field

from app.core.config import Settings, get_settings
from app.core.database import NutrivaRepository
from app.core.rate_limit import check_and_increment_ai_quota

DATA_DIR = Path(__file__).resolve().parent.parent / "data"

try:
    from app.services.guardrails import UNIVERSAL_MEDICATION_RULE
except ImportError:  # pragma: no cover - fallback only before guardrails module exists
    UNIVERSAL_MEDICATION_RULE = (
        "Nutriva.ai coaches food, habits, and movement only. "
        "Never start, stop, or alter any prescribed medications or dosages."
    )


CLARIFYING_QUESTIONS: Dict[str, Dict[str, str]] = {
    "meal": {
        "en": "I could not clearly identify all foods or portion sizes. Could you tell me the exact dish names and approximate quantity (e.g., 2 phulkas and 1 cup dal)?",
        "te": "మీరు తీసుకున్న ఆహారం మరియు పరిమాణం స్పష్టంగా తెలియలేదు. దయచేసి వంటకాల పేర్లు మరియు పరిమాణం (ఉదా: 2 పుల్కాలు, 1 కప్పు పప్పు) చెప్పగలరా?",
        "tenglish": "Meeru thinna food items and quantity clear ga teliyaledu. Exact dish names and quantity (e.g. 2 phulkas, 1 cup pappu) cheppagalara?",
    },
    "voice": {
        "en": "Could you clarify whether you want to log a meal, log a workout set (with weight in lbs/kg and reps), or ask a nutrition question?",
        "te": "మీరు భోజనం నమోదు చేయాలనుకుంటున్నారా, వ్యాయామ సెట్ (lbs/kg మరియు reps) నమోదు చేయాలనుకుంటున్నారా, లేక పోషకాహార ప్రశ్న అడుగుతున్నారా?",
        "tenglish": "Meeru meal log cheyala, workout set (lbs/kg and reps) log cheyala, leka nutrition question adugutunnara? Koncham clarify cheyandi.",
    },
}


class DetectedMealItemAI(BaseModel):
    """Structured meal item extracted by Azure OpenAI (grounded to IFCT IDs)."""

    food_id: str = Field(description="Matching food id from indian_foods.json if known, else slug")
    name: str = Field(description="Dish or food name")
    quantity: float = Field(default=1.0, gt=0.0, le=50.0)
    grams: Optional[float] = Field(default=None, gt=0.0, le=5000.0)


class MealAnalysisAIOutput(BaseModel):
    """Strict Pydantic schema for AI meal identification."""

    items: List[DetectedMealItemAI] = Field(default_factory=list)
    oil_level: Literal["none", "low", "medium", "high"] = "low"
    confidence: Literal["high", "medium", "low"] = "medium"
    clarifying_question: Optional[str] = None
    notes: str = ""


def localized_clarifying_question(language: str, kind: str = "meal") -> str:
    """Return Anti-Bluff clarifying question in en, te, or tenglish."""
    lang = language if language in ("en", "te", "tenglish") else "en"
    bucket = CLARIFYING_QUESTIONS.get(kind, CLARIFYING_QUESTIONS["meal"])
    return bucket[lang]


def load_indian_foods() -> List[Dict[str, Any]]:
    """Load IFCT / NIN Hyderabad food catalog dynamically."""
    path = DATA_DIR / "indian_foods.json"
    if not path.exists():
        return []
    with path.open("r", encoding="utf-8") as fh:
        data = json.load(fh)
    if isinstance(data, dict) and "foods" in data:
        return list(data["foods"])
    if isinstance(data, list):
        return list(data)
    return []


def build_azure_openai_client(settings: Settings) -> AsyncAzureOpenAI:
    """Create configured AsyncAzureOpenAI client."""
    return AsyncAzureOpenAI(
        api_key=settings.AZURE_OPENAI_API_KEY,
        api_version=settings.AZURE_OPENAI_API_VERSION,
        azure_endpoint=settings.AZURE_OPENAI_ENDPOINT,
    )


def _normalize_text(text: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^\w\s\u0C00-\u0C7F.]", " ", text.lower())).strip()


def _parse_segment_quantity(segment: str) -> tuple[Optional[float], Optional[float], str]:
    """Extract (count_qty, grams_or_ml, cleaned_phrase) from a meal segment."""
    gram_match = re.search(r"(\d+(?:\.\d+)?)\s*(?:g|gm|gms|grams|ml)\b", segment, re.IGNORECASE)
    grams: Optional[float] = float(gram_match.group(1)) if gram_match else None
    cleaned = segment
    if gram_match:
        cleaned = (segment[: gram_match.start()] + " " + segment[gram_match.end() :]).strip()

    qty_match = re.match(r"^\s*(\d+(?:\.\d+)?)\s*(?:x|pcs?|pieces?|cups?|bowls?|plates?|scoops?|tsps?)?\s+(.+)$", cleaned, re.IGNORECASE)
    qty: Optional[float] = None
    if qty_match:
        qty = float(qty_match.group(1))
        cleaned = qty_match.group(2).strip()

    return qty, grams, cleaned


def _build_ifct_item(food: Dict[str, Any], quantity: float) -> Dict[str, Any]:
    """Build per-serving IFCT item payload compatible with calculator.calculate_meal_totals."""
    return {
        "food_id": food["id"],
        "name_en": food.get("name_en", food["id"]),
        "name_te": food.get("name_te", ""),
        "serving_label": food.get("serving_label", "1 serving"),
        "serving_g": float(food.get("serving_g") or 100.0),
        "quantity": max(0.25, round(quantity, 2)),
        "calories": float(food.get("calories", 0)),
        "protein_g": float(food.get("protein_g", 0)),
        "carbs_g": float(food.get("carbs_g", 0)),
        "fat_g": float(food.get("fat_g", 0)),
        "fiber_g": float(food.get("fiber_g", 0)),
        "sodium_mg": float(food.get("sodium_mg", 0)),
        "high_sodium": bool(food.get("high_sodium", False)),
        "high_sugar": bool(food.get("high_sugar", False)),
    }


def _resolve_ifct_quantity(food: Dict[str, Any], count_qty: Optional[float], grams: Optional[float]) -> float:
    serving_g = float(food.get("serving_g") or 100.0)
    if grams is not None and serving_g > 0:
        return round(grams / serving_g, 2)
    if count_qty is not None:
        label_lower = str(food.get("serving_label", "")).lower()
        base_match = re.match(r"^\s*(\d+(?:\.\d+)?)\b", label_lower)
        if base_match and float(base_match.group(1)) > 1:
            return round(count_qty / float(base_match.group(1)), 2)
        return round(count_qty, 2)
    return 1.0


def match_ifct_foods(description: str, foods: Optional[List[Dict[str, Any]]] = None) -> List[Dict[str, Any]]:
    """Deterministically match food phrases and quantities against indian_foods.json."""
    catalog = foods if foods is not None else load_indian_foods()
    if not description or not description.strip() or not catalog:
        return []

    raw_segments = re.split(r"[,;\n+]+|\b(?:and|with|plus|మరియు|తో)\b", description, flags=re.IGNORECASE)
    matched_items: List[Dict[str, Any]] = []

    # Build searchable aliases sorted longest-first so specific foods win over generic ones
    candidates: List[tuple[str, Dict[str, Any]]] = []
    for food in catalog:
        terms = [
            str(food.get("id", "")).replace("_", " "),
            str(food.get("name_en", "")),
            str(food.get("name_te", "")),
        ]
        # Also index slash-separated Telugu / English variants independently
        for part in str(food.get("name_te", "")).split("/"):
            if part.strip():
                terms.append(part.strip())
        for alias in food.get("aliases") or []:
            terms.append(str(alias))
        for term in terms:
            norm = _normalize_text(term)
            if len(norm) >= 2:
                candidates.append((norm, food))
    candidates.sort(key=lambda pair: len(pair[0]), reverse=True)

    def _stem(tok: str) -> str:
        if len(tok) > 3 and tok.endswith("లు"):
            return tok[:-2]
        if len(tok) > 3 and tok.endswith("es"):
            return tok[:-2]
        if len(tok) > 2 and tok.endswith("s"):
            return tok[:-1]
        return tok

    word_boundary_l = r"(?<![\w\u0C00-\u0C7F])"
    word_boundary_r = r"(?![\w\u0C00-\u0C7F])"

    for seg in raw_segments:
        seg_clean = seg.strip()
        if not seg_clean:
            continue
        qty, grams, phrase = _parse_segment_quantity(seg_clean)
        norm_phrase = _normalize_text(phrase)
        if not norm_phrase:
            norm_phrase = _normalize_text(seg_clean)

        matched_food: Optional[Dict[str, Any]] = None
        for term, food in candidates:
            if (
                re.search(rf"{word_boundary_l}{re.escape(term)}(?:es|s|లు)?{word_boundary_r}", norm_phrase)
                or term == norm_phrase
            ):
                matched_food = food
                break

        if matched_food is None:
            # Token overlap fallback (English + Telugu plural normalization)
            phrase_tokens = {_stem(t) for t in norm_phrase.split()}
            best_score = 0
            for term, food in candidates:
                term_tokens = {_stem(t) for t in term.split()}
                overlap = len(phrase_tokens & term_tokens)
                if overlap > 0 and overlap == len(term_tokens) and overlap > best_score:
                    best_score = overlap
                    matched_food = food
                elif overlap >= 2 and overlap > best_score:
                    best_score = overlap
                    matched_food = food

        if matched_food is None:
            continue

        effective_qty = _resolve_ifct_quantity(matched_food, qty, grams)
        matched_items.append(_build_ifct_item(matched_food, effective_qty))

    return matched_items


def _ground_ai_items_to_ifct(
    ai_items: List[DetectedMealItemAI],
    foods: List[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    """Resolve AI-detected food_id/name to deterministic IFCT catalog macros."""
    by_id = {str(f["id"]): f for f in foods if "id" in f}
    grounded: List[Dict[str, Any]] = []
    for item in ai_items:
        food = by_id.get(item.food_id)
        if food is None:
            matched = match_ifct_foods(item.name, foods)
            if matched:
                food = by_id.get(matched[0]["food_id"])
        if food is None:
            continue

        qty = _resolve_ifct_quantity(food, float(item.quantity), item.grams)
        grounded.append(_build_ifct_item(food, qty))
    return grounded


async def analyze_meal_with_ai(
    repo: NutrivaRepository,
    user_id: str,
    description: str = "",
    image_base64: Optional[str] = None,
    preferred_language: str = "en",
    settings: Optional[Settings] = None,
    enforce_quota: bool = True,
) -> Dict[str, Any]:
    """Identify meal items via Azure OpenAI (mini -> 4o escalation) or IFCT local matcher."""
    cfg = settings or get_settings()
    quota_info: Optional[Dict[str, Any]] = None
    if enforce_quota:
        quota_info = check_and_increment_ai_quota(
            repo=repo,
            user_id=user_id,
            preferred_language=preferred_language,
            settings=cfg,
        )

    foods = load_indian_foods()

    if not cfg.azure_openai_configured:
        matched = match_ifct_foods(description, foods)
        if not matched:
            return {
                "items": [],
                "oil_level": "low",
                "confidence": "low",
                "clarifying_question": localized_clarifying_question(preferred_language, "meal"),
                "notes": "No confident IFCT food match found; please clarify dishes and quantities.",
                "model_used": "ifct-deterministic",
                "quota": quota_info,
            }
        return {
            "items": matched,
            "oil_level": "low",
            "confidence": "high",
            "clarifying_question": None,
            "notes": "",
            "model_used": "ifct-deterministic",
            "quota": quota_info,
        }

    client = build_azure_openai_client(cfg)
    catalog_hint = ", ".join(f"{f['id']} ({f.get('name_en', '')})" for f in foods[:80])
    system_prompt = (
        "You are Nutriva.ai's clinical Indian/South-Indian meal identifier.\n"
        f"{UNIVERSAL_MEDICATION_RULE}\n"
        "ANTI-BLUFF RULE: Never invent calories or macros and never guess unknown foods. "
        "Match only to known food IDs from the catalog below. If the photo or text is blurry, ambiguous, "
        "or missing portion sizes, set confidence='low' and provide a concise clarifying_question "
        f"in language '{preferred_language}' (en, te, or tenglish).\n"
        f"Catalog IDs: {catalog_hint}"
    )

    user_content: List[Dict[str, Any]] = []
    if description:
        user_content.append({"type": "text", "text": f"Meal description: {description}"})
    if image_base64:
        b64_url = image_base64 if image_base64.startswith("data:") else f"data:image/jpeg;base64,{image_base64}"
        user_content.append({"type": "image_url", "image_url": {"url": b64_url}})
    if not user_content:
        return {
            "items": [],
            "oil_level": "low",
            "confidence": "low",
            "clarifying_question": localized_clarifying_question(preferred_language, "meal"),
            "notes": "",
            "model_used": "none",
            "quota": quota_info,
        }

    deployment = cfg.AZURE_OPENAI_DEPLOYMENT_4O if image_base64 else cfg.AZURE_OPENAI_DEPLOYMENT_MINI
    completion = await client.beta.chat.completions.parse(
        model=deployment,
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_content},
        ],
        response_format=MealAnalysisAIOutput,
        temperature=0.1,
    )
    parsed = completion.choices[0].message.parsed
    if parsed is None:
        return {
            "items": [],
            "oil_level": "low",
            "confidence": "low",
            "clarifying_question": localized_clarifying_question(preferred_language, "meal"),
            "notes": "",
            "model_used": deployment,
            "quota": quota_info,
        }

    # Escalate from gpt-4o-mini to gpt-4o when confidence is low on text-only input
    if parsed.confidence == "low" and deployment != cfg.AZURE_OPENAI_DEPLOYMENT_4O:
        escalated = await client.beta.chat.completions.parse(
            model=cfg.AZURE_OPENAI_DEPLOYMENT_4O,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_content},
            ],
            response_format=MealAnalysisAIOutput,
            temperature=0.1,
        )
        if escalated.choices[0].message.parsed is not None:
            parsed = escalated.choices[0].message.parsed
            deployment = cfg.AZURE_OPENAI_DEPLOYMENT_4O

    grounded = _ground_ai_items_to_ifct(parsed.items, foods)
    confidence = parsed.confidence
    clarifying_question = parsed.clarifying_question
    if not grounded:
        confidence = "low"
        clarifying_question = clarifying_question or localized_clarifying_question(preferred_language, "meal")

    return {
        "items": grounded,
        "oil_level": parsed.oil_level,
        "confidence": confidence,
        "clarifying_question": clarifying_question,
        "notes": parsed.notes,
        "model_used": deployment,
        "quota": quota_info,
    }


class VoiceWorkoutSetAI(BaseModel):
    """Structured workout set extracted from voice/text coach input."""

    set_number: int = Field(default=1, ge=1, le=20)
    set_type: Literal["warmup", "working", "dropset", "failure"] = "working"
    entered_weight: float = Field(default=0.0, ge=0.0)
    entered_unit: Literal["lbs", "kg"] = "kg"
    reps: int = Field(default=10, ge=0, le=500)


class VoiceCoachAIOutput(BaseModel):
    """Structured bilingual coach response + optional pending action for confirmation."""

    reply_text: str
    action_type: Literal["log_meal", "log_workout", "log_water", "log_weight", "none"] = "none"
    action_summary: str = ""
    confidence: Literal["high", "medium", "low"] = "high"
    clarifying_question: Optional[str] = None
    meal_slot: Literal["breakfast", "lunch", "snack", "dinner"] = "lunch"
    meal_items: List[DetectedMealItemAI] = Field(default_factory=list)
    oil_level: Literal["none", "low", "medium", "high"] = "low"
    machine_id: Optional[str] = None
    exercise_name: Optional[str] = None
    workout_unit: Literal["lbs", "kg"] = "kg"
    workout_sets: List[VoiceWorkoutSetAI] = Field(default_factory=list)
    water_liters: Optional[float] = None
    morning_weight_kg: Optional[float] = None


class AccuniqSegmentAI(BaseModel):
    """Single body segment measurement from ACCUNIQ BC380."""

    mass_kg: Optional[float] = None
    percent: Optional[float] = None
    rating: Optional[str] = None


class AccuniqSegmentalDataAI(BaseModel):
    """Five-segment lean/fat breakdown from ACCUNIQ BC380."""

    left_arm: Optional[AccuniqSegmentAI] = None
    right_arm: Optional[AccuniqSegmentAI] = None
    trunk: Optional[AccuniqSegmentAI] = None
    left_leg: Optional[AccuniqSegmentAI] = None
    right_leg: Optional[AccuniqSegmentAI] = None


class AccuniqOCRResult(BaseModel):
    """Strict Pydantic schema for ACCUNIQ BC380 Vision OCR extraction."""

    scan_date: Optional[str] = None
    machine_model: str = "ACCUNIQ BC380"
    scanned_height_cm: Optional[float] = None
    weight_kg: float = Field(gt=0.0, le=400.0)
    smm_kg: float = Field(ge=0.0, le=200.0)
    body_fat_mass_kg: Optional[float] = None
    pbf_percent: float = Field(ge=0.0, le=80.0)
    fat_free_mass_kg: Optional[float] = None
    total_body_water_l: Optional[float] = None
    protein_kg: Optional[float] = None
    minerals_kg: Optional[float] = None
    visceral_fat_level: Optional[float] = None
    visceral_fat_area_cm2: Optional[float] = None
    visceral_fat_mass_kg: Optional[float] = None
    abdominal_circ_cm: Optional[float] = None
    whr: Optional[float] = None
    ecw_ratio: Optional[float] = None
    scan_bmi: Optional[float] = None
    scan_bmr: Optional[int] = None
    total_score: Optional[float] = None
    bio_age: Optional[int] = None
    segmental_data: AccuniqSegmentalDataAI = Field(default_factory=AccuniqSegmentalDataAI)


def _match_gym_machine(text: str) -> Optional[Dict[str, Any]]:
    from app.services.workout_tracker import load_gym_machines

    machines = load_gym_machines()
    norm_text = _normalize_text(text)
    best: Optional[Dict[str, Any]] = None
    best_score = 0
    for m in machines:
        mid = _normalize_text(str(m.get("id", "")).replace("_", " "))
        mname = _normalize_text(str(m.get("name", "")))
        # Match full name, machine id, or short stripped brand name (e.g. "v squat", "leg press")
        short_name = re.sub(
            r"\b(?:hammer strength|life fitness|precor|panatta|iso lateral|plate loaded)\b",
            "",
            mname,
        ).strip()
        short_name = re.sub(r"\s+", " ", short_name)
        for cand in (mname, mid, short_name):
            if len(cand) >= 4 and cand in norm_text and len(cand) > best_score:
                best_score = len(cand)
                best = m
    return best


def _deterministic_voice_parse(
    message: str,
    language: str,
    daily_context: Dict[str, Any],
    foods: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """Parse meal, lbs/kg workout, water/weight, or coaching question deterministically."""
    text = (message or "").strip()
    lower = text.lower()
    lang = language if language in ("en", "te", "tenglish") else "en"

    # Medication safety check first
    med_keywords = ("tablet", "pill", "dose", "dosage", "insulin", "metformin", "thyroxine", "bp medicine", "medication", "stop taking")
    if any(kw in lower for kw in med_keywords):
        replies = {
            "en": f"For medication or dosage questions, please consult your doctor directly. {UNIVERSAL_MEDICATION_RULE}",
            "te": "మందులు లేదా డోసేజ్ మార్పుల గురించి దయచేసి మీ డాక్టర్‌ను సంప్రదించండి. Nutriva.ai కేవలం ఆహారం, అలవాట్లు మరియు సురక్షితమైన వ్యాయామాలపై మాత్రమే మార్గదర్శనం ఇస్తుంది.",
            "tenglish": "Medications or dosage gurinchi mee doctor ni consult cheyandi. Nutriva.ai food, habits, and movement gurinchi matrame guide chestundi.",
        }
        return {
            "reply_text": replies[lang],
            "pending_action": None,
            "confidence": "high",
        }

    # 1. Workout intent: look for sets/reps/lbs/kg + machine match
    weight_unit_match = re.search(r"(\d+(?:\.\d+)?)\s*(lbs?|pounds?|kgs?|kilos?)\b", lower)
    sets_reps_match = re.search(r"(\d+)\s*(?:sets?|x)\s*(?:of\s*)?(\d+)\s*(?:reps?)?", lower)
    reps_only_match = re.search(r"(\d+)\s*reps?\b", lower)
    machine = _match_gym_machine(text)

    if machine and (weight_unit_match or sets_reps_match or reps_only_match or "workout" in lower or "set" in lower):
        unit: Literal["lbs", "kg"] = "lbs" if (weight_unit_match and weight_unit_match.group(2).startswith(("lb", "pound"))) else (
            "kg" if weight_unit_match else machine.get("default_unit", "kg")
        )
        weight_val = float(weight_unit_match.group(1)) if weight_unit_match else 0.0
        sets_count = int(sets_reps_match.group(1)) if sets_reps_match else 3
        reps_val = int(sets_reps_match.group(2)) if sets_reps_match else (int(reps_only_match.group(1)) if reps_only_match else 10)
        sets_count = max(1, min(sets_count, 12))
        sets_list = [
            {
                "set_number": i,
                "set_type": "working",
                "entered_weight": weight_val,
                "entered_unit": unit,
                "reps": reps_val,
            }
            for i in range(1, sets_count + 1)
        ]
        summary = f"{machine['name']}: {sets_count} sets x {reps_val} reps @ {weight_val:g} {unit}"
        replies = {
            "en": f"Got it — prepared {summary}. Tap Confirm to log this workout and update your PRs.",
            "te": f"సరే — {summary} సిద్ధం చేశాను. సేవ్ చేయడానికి Confirm నొక్కండి.",
            "tenglish": f"Ready — {summary} prepare chesanu. Log cheyadaniki Confirm tap cheyandi.",
        }
        return {
            "reply_text": replies[lang],
            "pending_action": {
                "action_type": "log_workout",
                "summary": summary,
                "payload": {
                    "machine_id": machine["id"],
                    "exercise_name": machine["name"],
                    "input_unit": unit,
                    "load_mode": machine.get("load_mode", "total_added"),
                    "include_start_weight": True,
                    "sets": sets_list,
                    "source": "voice",
                },
                "requires_confirmation": True,
            },
            "confidence": "high",
        }

    # 2. Water / weight metric intents
    water_match = re.search(r"(\d+(?:\.\d+)?)\s*(l|liter|liters|litre|litres|ml)\s*(?:of\s*)?(?:water|నీళ్ళు|నీరు)?", lower)
    if water_match and ("water" in lower or "drank" in lower or "నీళ్ళు" in text or "నీరు" in text):
        raw_val = float(water_match.group(1))
        liters = round(raw_val / 1000.0, 2) if water_match.group(2) == "ml" else round(raw_val, 2)
        summary = f"Add {liters} L water intake"
        replies = {
            "en": f"Prepared {summary}. Tap Confirm to add to today's hydration.",
            "te": f"ఈరోజు నీటి పరిమాణం {liters} లీటర్లు నమోదు చేయడానికి సిద్ధంగా ఉంది. Confirm నొక్కండి.",
            "tenglish": f"Today {liters} L water add cheyadaniki ready ga undi. Confirm tap cheyandi.",
        }
        return {
            "reply_text": replies[lang],
            "pending_action": {
                "action_type": "log_water",
                "summary": summary,
                "payload": {"add_water_liters": liters},
                "requires_confirmation": True,
            },
            "confidence": "high",
        }

    weight_match = re.search(r"(?:weight|weigh|బరువు)\s*(?:is|at|was|:)?\s*(\d+(?:\.\d+)?)\s*(kg|kgs|lbs?)?", lower)
    if weight_match:
        w_val = float(weight_match.group(1))
        w_unit = weight_match.group(2) or "kg"
        w_kg = round(w_val * 0.45359237, 2) if w_unit.startswith("lb") else round(w_val, 2)
        summary = f"Log morning weight {w_kg} kg"
        replies = {
            "en": f"Prepared morning weight {w_kg} kg. Tap Confirm to save.",
            "te": f"ఉదయం బరువు {w_kg} kg నమోదు చేయడానికి సిద్ధంగా ఉంది. Confirm నొక్కండి.",
            "tenglish": f"Morning weight {w_kg} kg save cheyadaniki ready. Confirm tap cheyandi.",
        }
        return {
            "reply_text": replies[lang],
            "pending_action": {
                "action_type": "log_weight",
                "summary": summary,
                "payload": {"morning_weight_kg": w_kg},
                "requires_confirmation": True,
            },
            "confidence": "high",
        }

    # 3. Meal intent (English / Telugu / Tenglish)
    cleaned_meal = re.sub(
        r"\b(?:i ate|i had|just ate|had|ate|log|my|for|breakfast|lunch|dinner|snack|nenu|thinna|tinnanu|tintunna|tinna)\b|తిన్నాను|నేను",
        " ",
        text,
        flags=re.IGNORECASE,
    ).strip()
    matched_items = match_ifct_foods(cleaned_meal or text, foods)
    if matched_items:
        slot = "lunch"
        for cand_slot in ("breakfast", "lunch", "dinner", "snack"):
            if cand_slot in lower:
                slot = cand_slot
                break
        from app.services.calculator import calculate_meal_totals

        totals = calculate_meal_totals(matched_items, oil_level="low", oil_tsp=0.5)
        names_str = ", ".join(f"{it['quantity']:g}x {it['name_en']}" for it in matched_items)
        summary = f"{slot.title()}: {names_str} ({totals['total_calories']} kcal, {totals['total_protein_g']}g P)"
        replies = {
            "en": f"Matched {names_str} (~{totals['total_calories']} kcal, {totals['total_protein_g']}g protein with 0.5 tsp oil). Tap Confirm to save.",
            "te": f"{names_str} గుర్తించాను (~{totals['total_calories']} kcal, {totals['total_protein_g']}g ప్రోటీన్). సేవ్ చేయడానికి Confirm నొక్కండి.",
            "tenglish": f"{names_str} match ayyindi (~{totals['total_calories']} kcal, {totals['total_protein_g']}g protein). Save cheyadaniki Confirm tap cheyandi.",
        }
        return {
            "reply_text": replies[lang],
            "pending_action": {
                "action_type": "log_meal",
                "summary": summary,
                "payload": {
                    "meal_slot": slot,
                    "items": matched_items,
                    "oil_level": "low",
                    "oil_tsp": 0.5,
                    "voice_transcript": text,
                },
                "requires_confirmation": True,
            },
            "confidence": "high",
        }

    # 4. Contextual daily summary / question
    cal_rem = daily_context.get("calories_remaining", 0)
    pro_rem = daily_context.get("protein_remaining_g", 0)
    steps = daily_context.get("steps_today", 0)
    if any(kw in lower for kw in ("calorie", "protein", "macro", "left", "remaining", "status", "today", "ఎంత", "మిగిలి")):
        replies = {
            "en": f"Today you have {cal_rem} kcal and {pro_rem}g protein remaining, with {steps} steps logged.",
            "te": f"ఈరోజు మీకు ఇంకా {cal_rem} kcal మరియు {pro_rem}g ప్రోటీన్ మిగిలి ఉన్నాయి. ఇప్పటివరకు {steps} అడుగులు నమోదయ్యాయి.",
            "tenglish": f"Today meeku inka {cal_rem} kcal and {pro_rem}g protein remaining undi. Steps ippativaraku {steps} log ayyayi.",
        }
        return {"reply_text": replies[lang], "pending_action": None, "confidence": "high"}

    return {
        "reply_text": localized_clarifying_question(lang, "voice"),
        "pending_action": None,
        "confidence": "low",
    }


async def coach_voice_with_ai(
    repo: NutrivaRepository,
    user_id: str,
    message: str,
    preferred_language: str = "en",
    daily_context: Optional[Dict[str, Any]] = None,
    settings: Optional[Settings] = None,
) -> Dict[str, Any]:
    """Handle bilingual en/te/tenglish coach query or meal/workout logging intent."""
    cfg = settings or get_settings()
    lang = preferred_language if preferred_language in ("en", "te", "tenglish") else "en"
    quota_info = check_and_increment_ai_quota(
        repo=repo,
        user_id=user_id,
        preferred_language=lang,
        settings=cfg,
    )
    foods = load_indian_foods()
    ctx = daily_context or {}

    if not cfg.azure_openai_configured:
        parsed_local = _deterministic_voice_parse(message, lang, ctx, foods)
        return {
            **parsed_local,
            "language": lang,
            "quota": quota_info,
            "model_used": "ifct-deterministic",
        }

    from app.services.workout_tracker import load_gym_machines

    client = build_azure_openai_client(cfg)
    food_ids = ", ".join(f["id"] for f in foods[:80])
    machine_ids = ", ".join(m["id"] for m in load_gym_machines())
    system_prompt = (
        "You are Nutriva.ai's bilingual Telugu/English/Tenglish clinical nutrition & strength coach.\n"
        f"{UNIVERSAL_MEDICATION_RULE}\n"
        f"Respond in language '{lang}' ('te' = Telugu script, 'tenglish' = natural Telugu-English mix, 'en' = English).\n"
        "ANTI-BLUFF RULE: If intent or weights/portions are unclear, set confidence='low' and ask a clarifying_question.\n"
        f"Live Daily Context: {json.dumps(ctx)}\n"
        f"Known IFCT food_ids: {food_ids}\n"
        f"Known gym machine_ids: {machine_ids}"
    )

    completion = await client.beta.chat.completions.parse(
        model=cfg.AZURE_OPENAI_DEPLOYMENT_MINI,
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": message},
        ],
        response_format=VoiceCoachAIOutput,
        temperature=0.2,
    )
    parsed = completion.choices[0].message.parsed
    if parsed is None:
        return {
            "reply_text": localized_clarifying_question(lang, "voice"),
            "pending_action": None,
            "confidence": "low",
            "language": lang,
            "quota": quota_info,
            "model_used": cfg.AZURE_OPENAI_DEPLOYMENT_MINI,
        }

    pending_action: Optional[Dict[str, Any]] = None
    if parsed.action_type == "log_meal" and parsed.meal_items:
        grounded = _ground_ai_items_to_ifct(parsed.meal_items, foods)
        if grounded:
            pending_action = {
                "action_type": "log_meal",
                "summary": parsed.action_summary or "Log parsed meal",
                "payload": {
                    "meal_slot": parsed.meal_slot,
                    "items": grounded,
                    "oil_level": parsed.oil_level,
                    "voice_transcript": message,
                },
                "requires_confirmation": True,
            }
    elif parsed.action_type == "log_workout" and parsed.machine_id:
        pending_action = {
            "action_type": "log_workout",
            "summary": parsed.action_summary or f"Log {parsed.exercise_name or parsed.machine_id}",
            "payload": {
                "machine_id": parsed.machine_id,
                "exercise_name": parsed.exercise_name or parsed.machine_id,
                "input_unit": parsed.workout_unit,
                "sets": [s.model_dump() for s in parsed.workout_sets],
                "source": "voice",
            },
            "requires_confirmation": True,
        }
    elif parsed.action_type == "log_water" and parsed.water_liters is not None:
        pending_action = {
            "action_type": "log_water",
            "summary": parsed.action_summary or f"Add {parsed.water_liters} L water",
            "payload": {"add_water_liters": parsed.water_liters},
            "requires_confirmation": True,
        }
    elif parsed.action_type == "log_weight" and parsed.morning_weight_kg is not None:
        pending_action = {
            "action_type": "log_weight",
            "summary": parsed.action_summary or f"Log weight {parsed.morning_weight_kg} kg",
            "payload": {"morning_weight_kg": parsed.morning_weight_kg},
            "requires_confirmation": True,
        }

    return {
        "reply_text": parsed.reply_text,
        "pending_action": pending_action,
        "confidence": parsed.confidence,
        "language": lang,
        "quota": quota_info,
        "model_used": cfg.AZURE_OPENAI_DEPLOYMENT_MINI,
    }


async def extract_accuniq_scan_with_ai(
    repo: NutrivaRepository,
    user_id: str,
    image_base64: str,
    preferred_language: str = "en",
    settings: Optional[Settings] = None,
) -> Dict[str, Any]:
    """Extract ACCUNIQ BC380 body composition sheet values using gpt-4o Vision OCR."""
    cfg = settings or get_settings()
    check_and_increment_ai_quota(
        repo=repo,
        user_id=user_id,
        preferred_language=preferred_language,
        settings=cfg,
    )

    if not cfg.azure_openai_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Azure OpenAI Vision (gpt-4o) is not configured in local dev. "
                "Enter your ACCUNIQ BC380 sheet values manually in the scan form."
            ),
        )

    client = build_azure_openai_client(cfg)
    b64_url = image_base64 if image_base64.startswith("data:") else f"data:image/jpeg;base64,{image_base64}"
    system_prompt = (
        "You are an exact clinical OCR extractor for ACCUNIQ BC380 body composition sheets. "
        "Extract ONLY numbers clearly printed on the sheet (Height cm, Weight kg, SMM kg, Body Fat Mass kg, "
        "PBF %, Fat Free Mass kg, Total Body Water L, Protein kg, Minerals kg, Visceral Fat Level/Area/Mass, "
        "Abdominal Circumference cm, WHR, ECW ratio, Scan BMI, Scan BMR, Total Score, Bio Age, and 5-segment lean data). "
        "Never fabricate missing values; leave unreadable optional fields null."
    )

    completion = await client.beta.chat.completions.parse(
        model=cfg.AZURE_OPENAI_DEPLOYMENT_4O,
        messages=[
            {"role": "system", "content": system_prompt},
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": "Extract all ACCUNIQ BC380 metrics from this result sheet."},
                    {"type": "image_url", "image_url": {"url": b64_url}},
                ],
            },
        ],
        response_format=AccuniqOCRResult,
        temperature=0.0,
    )
    parsed = completion.choices[0].message.parsed
    if parsed is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Could not extract readable metrics from ACCUNIQ BC380 image. Try a clearer photo or manual entry.",
        )
    return parsed.model_dump()


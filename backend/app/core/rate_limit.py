"""Per-user daily AI call rate limiter stored in user_coach_memory."""

from __future__ import annotations

from fastapi import HTTPException, status

from app.core.config import Settings, get_settings
from app.core.database import NutrivaRepository, today_ist

LIMIT_MESSAGES = {
    "en": "Daily AI limit reached ({limit} calls/day) to protect family credits. You can still log meals, workouts, and weight manually.",
    "te": "ఈరోజు AI పరిమితి ({limit} సార్లు) పూర్తయింది. మీరు మీ భోజనం మరియు వ్యాయామాలను మాన్యువల్‌గా నమోదు చేయవచ్చు.",
    "tenglish": "Today AI limit ({limit} calls) ayipoyindi. Meals and workouts manual ga log cheyachu, tomorrow malli reset avtundi.",
}


def check_and_increment_ai_quota(
    repo: NutrivaRepository,
    user_id: str,
    preferred_language: str = "en",
    settings: Settings | None = None,
) -> dict:
    """Enforce MAX_DAILY_AI_CALLS per user per IST day and increment counter."""
    cfg = settings or get_settings()
    today_str = today_ist().isoformat()
    memory = repo.get_coach_memory(user_id)

    count = int(memory.get("daily_ai_calls_count") or 0)
    last_date = str(memory.get("daily_ai_calls_date") or "")

    if last_date != today_str:
        count = 0

    if count >= cfg.MAX_DAILY_AI_CALLS:
        template = LIMIT_MESSAGES.get(preferred_language, LIMIT_MESSAGES["en"])
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=template.format(limit=cfg.MAX_DAILY_AI_CALLS),
        )

    updated = repo.update_coach_memory(
        user_id,
        {
            "daily_ai_calls_count": count + 1,
            "daily_ai_calls_date": today_str,
        },
    )
    return {
        "used": int(updated.get("daily_ai_calls_count") or count + 1),
        "limit": cfg.MAX_DAILY_AI_CALLS,
        "remaining": max(0, cfg.MAX_DAILY_AI_CALLS - (count + 1)),
    }

"""Scheduled cron jobs (X-Cron-Secret) and JWT-protected user nudges + Web Push subscription."""

from __future__ import annotations

import json
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.core.auth import AuthenticatedUser, get_current_user, verify_cron_secret
from app.core.config import Settings, get_settings
from app.core.database import NutrivaRepository
from app.services.adaptive_tdee import run_weekly_adaptive_tdee_for_user
from app.services.habit_memory import generate_user_nudges, update_user_habit_memory

router = APIRouter(prefix="/api/coach", tags=["coach"])


def get_repo(settings: Settings = Depends(get_settings)) -> NutrivaRepository:
    """Provide repository bound to active settings."""
    return NutrivaRepository(settings=settings)


class PushSubscribeRequest(BaseModel):
    """Browser PushSubscription JSON payload."""

    subscription: Dict[str, Any] = Field(default_factory=dict)


def _send_web_push(
    subscription: Dict[str, Any],
    payload: Dict[str, Any],
    settings: Settings,
) -> bool:
    if not settings.VAPID_PRIVATE_KEY or not subscription:
        return False
    try:
        from pywebpush import webpush

        webpush(
            subscription_info=subscription,
            data=json.dumps(payload),
            vapid_private_key=settings.VAPID_PRIVATE_KEY,
            vapid_claims={"sub": settings.VAPID_CLAIMS_EMAIL},
        )
        return True
    except Exception:
        return False


@router.post("/nightly-update", dependencies=[Depends(verify_cron_secret)])
def cron_nightly_update(
    user_id: Optional[str] = None,
    repo: NutrivaRepository = Depends(get_repo),
) -> Dict[str, Any]:
    """Nightly cron updating compact 3-layer habit_summary in user_coach_memory."""
    targets = [{"id": user_id}] if user_id else repo.list_all_profiles()
    results = [update_user_habit_memory(repo, str(p["id"])) for p in targets]
    return {"status": "ok", "updated_count": len(results), "results": results}


@router.post("/weekly-tdee", dependencies=[Depends(verify_cron_secret)])
def cron_weekly_tdee(
    user_id: Optional[str] = None,
    repo: NutrivaRepository = Depends(get_repo),
) -> Dict[str, Any]:
    """Weekly cron running 14-day adaptive TDEE (>=11 days gate) across family profiles."""
    targets = [{"id": user_id}] if user_id else repo.list_all_profiles()
    results = [run_weekly_adaptive_tdee_for_user(repo, str(p["id"])) for p in targets]
    return {"status": "ok", "processed_count": len(results), "results": results}


@router.post("/nudges", dependencies=[Depends(verify_cron_secret)])
def cron_dispatch_nudges(
    user_id: Optional[str] = None,
    settings: Settings = Depends(get_settings),
    repo: NutrivaRepository = Depends(get_repo),
) -> Dict[str, Any]:
    """Generate clinical/habit nudges and dispatch Web Push notifications."""
    targets = [repo.ensure_profile(user_id)] if user_id else repo.list_all_profiles()
    dispatched: List[Dict[str, Any]] = []
    push_sent = 0
    for prof in targets:
        uid = str(prof["id"])
        nudges = generate_user_nudges(repo, uid)
        sub = prof.get("push_subscription")
        if nudges and isinstance(sub, dict):
            top = nudges[0]
            if _send_web_push(
                sub,
                {"title": top["title"], "body": top["message"], "url": top.get("action_href", "/dashboard")},
                settings,
            ):
                push_sent += 1
        dispatched.append({"user_id": uid, "nudges_count": len(nudges)})
    return {"status": "ok", "push_sent": push_sent, "users": dispatched}


@router.get("/nudges/me")
def get_my_nudges(
    user: AuthenticatedUser = Depends(get_current_user),
    repo: NutrivaRepository = Depends(get_repo),
) -> List[Dict[str, Any]]:
    """Return personalized live coaching nudges for the authenticated user."""
    return generate_user_nudges(repo, user.user_id)


@router.post("/push-subscribe")
def subscribe_web_push(
    payload: PushSubscribeRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    repo: NutrivaRepository = Depends(get_repo),
) -> Dict[str, str]:
    """Save user's browser Web Push subscription JSON."""
    repo.update_profile(user.user_id, {"push_subscription": payload.subscription})
    return {"status": "subscribed"}

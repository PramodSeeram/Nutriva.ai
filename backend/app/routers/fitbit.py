"""Fitbit OAuth2 PKCE connect, callback, status, and daily metric sync router."""

from __future__ import annotations

import base64
import hashlib
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional
from urllib.parse import urlencode

import httpx
import jwt
from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import RedirectResponse

from app.core.auth import AuthenticatedUser, get_current_user
from app.core.config import Settings, get_settings
from app.core.database import NutrivaRepository, today_ist

router = APIRouter(prefix="/api/fitbit", tags=["fitbit"])

FITBIT_AUTH_URL = "https://www.fitbit.com/oauth2/authorize"
FITBIT_TOKEN_URL = "https://api.fitbit.com/oauth2/token"
FITBIT_API_BASE = "https://api.fitbit.com/1/user/-"


def get_repo(settings: Settings = Depends(get_settings)) -> NutrivaRepository:
    """Provide repository bound to active settings."""
    return NutrivaRepository(settings=settings)


def _pkce_pair() -> tuple[str, str]:
    verifier = secrets.token_urlsafe(64)[:96]
    digest = hashlib.sha256(verifier.encode("ascii")).digest()
    challenge = base64.urlsafe_b64encode(digest).decode("ascii").rstrip("=")
    return verifier, challenge


def _encode_pkce_state(user_id: str, code_verifier: str, settings: Settings) -> str:
    secret = settings.SUPABASE_JWT_SECRET or settings.JWT_DEV_SECRET
    now = datetime.now(timezone.utc)
    return jwt.encode(
        {
            "sub": user_id,
            "cv": code_verifier,
            "iat": int(now.timestamp()),
            "exp": int((now + timedelta(minutes=15)).timestamp()),
        },
        secret,
        algorithm="HS256",
    )


def _decode_pkce_state(state: str, settings: Settings) -> Dict[str, str]:
    secrets_list = []
    if settings.SUPABASE_JWT_SECRET:
        secrets_list.append(settings.SUPABASE_JWT_SECRET)
    if settings.JWT_DEV_SECRET:
        secrets_list.append(settings.JWT_DEV_SECRET)

    for secret in secrets_list:
        try:
            payload = jwt.decode(state, secret, algorithms=["HS256"])
            if payload.get("sub") and payload.get("cv"):
                return {"user_id": str(payload["sub"]), "code_verifier": str(payload["cv"])}
        except jwt.PyJWTError:
            continue
    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid or expired Fitbit OAuth state.")


@router.get("/status")
def fitbit_status(
    user: AuthenticatedUser = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
    repo: NutrivaRepository = Depends(get_repo),
) -> Dict[str, Any]:
    """Return Fitbit connection status and today's synced metrics."""
    token_row = repo.get_fitbit_tokens(user.user_id)
    today_str = today_ist().isoformat()
    metric = repo.get_daily_metric(user.user_id, today_str) or {}
    return {
        "connected": token_row is not None,
        "fitbit_user_id": token_row.get("fitbit_user_id") if token_row else None,
        "last_synced_at": metric.get("fitbit_synced_at"),
        "configured": bool(settings.FITBIT_CLIENT_ID),
        "steps": metric.get("steps"),
        "sleep_hours": metric.get("sleep_hours"),
        "resting_hr": metric.get("resting_hr"),
        "active_calories": metric.get("active_calories"),
    }


@router.post("/connect")
def fitbit_connect(
    user: AuthenticatedUser = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
) -> Dict[str, str]:
    """Generate Fitbit OAuth2 PKCE authorization URL."""
    if not settings.FITBIT_CLIENT_ID:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Fitbit OAuth2 client ID is not configured.",
        )
    verifier, challenge = _pkce_pair()
    state = _encode_pkce_state(user.user_id, verifier, settings)
    params = urlencode(
        {
            "response_type": "code",
            "client_id": settings.FITBIT_CLIENT_ID,
            "redirect_uri": settings.FITBIT_REDIRECT_URI,
            "scope": "activity heartrate sleep profile",
            "code_challenge": challenge,
            "code_challenge_method": "S256",
            "state": state,
        }
    )
    return {"authorize_url": f"{FITBIT_AUTH_URL}?{params}", "state": state}


@router.get("/callback")
async def fitbit_callback(
    code: str = Query(..., min_length=1),
    state: str = Query(..., min_length=1),
    settings: Settings = Depends(get_settings),
    repo: NutrivaRepository = Depends(get_repo),
) -> RedirectResponse:
    """Handle Fitbit OAuth2 PKCE callback and persist user tokens."""
    if not settings.FITBIT_CLIENT_ID:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Fitbit not configured.")

    decoded = _decode_pkce_state(state, settings)
    form_data = {
        "client_id": settings.FITBIT_CLIENT_ID,
        "grant_type": "authorization_code",
        "redirect_uri": settings.FITBIT_REDIRECT_URI,
        "code": code,
        "code_verifier": decoded["code_verifier"],
    }
    headers = {"Content-Type": "application/x-www-form-urlencoded"}
    auth = (settings.FITBIT_CLIENT_ID, settings.FITBIT_CLIENT_SECRET) if settings.FITBIT_CLIENT_SECRET else None

    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.post(FITBIT_TOKEN_URL, data=form_data, headers=headers, auth=auth)
    if resp.status_code >= 400:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Fitbit token exchange failed.")

    tok = resp.json()
    expires_in = int(tok.get("expires_in") or 28800)
    expires_at = (datetime.now(timezone.utc) + timedelta(seconds=expires_in)).isoformat()
    repo.save_fitbit_tokens(
        decoded["user_id"],
        {
            "fitbit_user_id": str(tok.get("user_id") or "fitbit-user"),
            "access_token": tok["access_token"],
            "refresh_token": tok.get("refresh_token", ""),
            "expires_at": expires_at,
        },
    )
    redirect_url = f"{settings.FRONTEND_APP_URL.rstrip('/')}/settings?fitbit=connected"
    return RedirectResponse(url=redirect_url, status_code=status.HTTP_302_FOUND)


async def _refresh_fitbit_token_if_needed(
    repo: NutrivaRepository,
    user_id: str,
    token_row: Dict[str, Any],
    settings: Settings,
) -> str:
    expires_raw = str(token_row.get("expires_at") or "")
    try:
        expires_dt = datetime.fromisoformat(expires_raw.replace("Z", "+00:00"))
    except ValueError:
        expires_dt = datetime.now(timezone.utc) - timedelta(minutes=1)

    if expires_dt > datetime.now(timezone.utc) + timedelta(minutes=2):
        return str(token_row["access_token"])

    if not token_row.get("refresh_token") or not settings.FITBIT_CLIENT_ID:
        return str(token_row["access_token"])

    auth = (settings.FITBIT_CLIENT_ID, settings.FITBIT_CLIENT_SECRET) if settings.FITBIT_CLIENT_SECRET else None
    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.post(
            FITBIT_TOKEN_URL,
            data={
                "grant_type": "refresh_token",
                "refresh_token": token_row["refresh_token"],
                "client_id": settings.FITBIT_CLIENT_ID,
            },
            headers={"Content-Type": "application/x-www-form-urlencoded"},
            auth=auth,
        )
    if resp.status_code >= 400:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Fitbit token refresh failed.")
    tok = resp.json()
    expires_in = int(tok.get("expires_in") or 28800)
    expires_at = (datetime.now(timezone.utc) + timedelta(seconds=expires_in)).isoformat()
    repo.save_fitbit_tokens(
        user_id,
        {
            "fitbit_user_id": str(tok.get("user_id") or token_row.get("fitbit_user_id", "")),
            "access_token": tok["access_token"],
            "refresh_token": tok.get("refresh_token", token_row["refresh_token"]),
            "expires_at": expires_at,
        },
    )
    return str(tok["access_token"])


@router.post("/sync")
async def fitbit_sync(
    user: AuthenticatedUser = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
    repo: NutrivaRepository = Depends(get_repo),
) -> Dict[str, Any]:
    """Fetch today's steps, sleep, resting HR, and active calories from Fitbit API."""
    token_row = repo.get_fitbit_tokens(user.user_id)
    if token_row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Fitbit account is not connected.")

    access_token = await _refresh_fitbit_token_if_needed(repo, user.user_id, token_row, settings)
    today_str = today_ist().isoformat()
    auth_headers = {"Authorization": f"Bearer {access_token}"}

    steps: Optional[int] = None
    active_calories: Optional[int] = None
    resting_hr: Optional[int] = None
    sleep_hours: Optional[float] = None

    async with httpx.AsyncClient(timeout=15.0) as client:
        act_resp = await client.get(f"{FITBIT_API_BASE}/activities/date/{today_str}.json", headers=auth_headers)
        if act_resp.status_code == 200:
            summary = act_resp.json().get("summary") or {}
            if summary.get("steps") is not None:
                steps = int(summary["steps"])
            if summary.get("activityCalories") is not None:
                active_calories = int(summary["activityCalories"])
            if summary.get("restingHeartRate") is not None:
                resting_hr = int(summary["restingHeartRate"])

        sleep_resp = await client.get(f"{FITBIT_API_BASE}/sleep/date/{today_str}.json", headers=auth_headers)
        if sleep_resp.status_code == 200:
            s_summary = sleep_resp.json().get("summary") or {}
            total_mins = s_summary.get("totalMinutesAsleep")
            if total_mins is not None:
                sleep_hours = round(float(total_mins) / 60.0, 2)

    updates: Dict[str, Any] = {"fitbit_synced_at": datetime.now(timezone.utc).isoformat()}
    if steps is not None:
        updates["steps"] = steps
    if active_calories is not None:
        updates["active_calories"] = active_calories
    if resting_hr is not None:
        updates["resting_hr"] = resting_hr
    if sleep_hours is not None:
        updates["sleep_hours"] = sleep_hours

    saved = repo.upsert_daily_metrics(user.user_id, today_str, updates)
    return {"status": "synced", "metrics": saved}

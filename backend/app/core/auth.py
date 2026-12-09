"""JWT authentication and cron secret verification dependencies."""

from __future__ import annotations

import hmac
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Optional

import jwt
from fastapi import Depends, Header, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.config import Settings, get_settings

bearer_scheme = HTTPBearer(auto_error=False)


@dataclass
class AuthenticatedUser:
    """Verified user identity extracted from JWT."""

    user_id: str
    email: str = ""


def _decode_jwt(token: str, settings: Settings) -> Optional[AuthenticatedUser]:
    secrets = []
    if settings.SUPABASE_JWT_SECRET:
        secrets.append(settings.SUPABASE_JWT_SECRET)
    if settings.ENV != "production" and settings.JWT_DEV_SECRET:
        secrets.append(settings.JWT_DEV_SECRET)

    for secret in secrets:
        try:
            payload = jwt.decode(
                token,
                secret,
                algorithms=["HS256"],
                options={"verify_aud": False},
            )
            sub = payload.get("sub")
            if sub:
                return AuthenticatedUser(user_id=str(sub), email=str(payload.get("email", "")))
        except jwt.PyJWTError:
            continue
    return None


def create_dev_jwt(user_id: str, email: str, settings: Optional[Settings] = None) -> str:
    """Issue a signed local-dev JWT when cloud Supabase is not configured."""
    cfg = settings or get_settings()
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user_id,
        "email": email,
        "role": "authenticated",
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(days=30)).timestamp()),
    }
    secret = cfg.SUPABASE_JWT_SECRET or cfg.JWT_DEV_SECRET
    return jwt.encode(payload, secret, algorithm="HS256")


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    settings: Settings = Depends(get_settings),
) -> AuthenticatedUser:
    """Verify Supabase JWT or local-dev HS256 JWT on every protected endpoint."""
    if credentials is None or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing Authorization Bearer token",
        )

    token = credentials.credentials
    user = _decode_jwt(token, settings)
    if user is not None:
        return user

    if settings.use_supabase:
        try:
            from supabase import create_client

            client = create_client(settings.SUPABASE_URL, settings.SUPABASE_ANON_KEY or settings.SUPABASE_SERVICE_ROLE_KEY)
            resp = client.auth.get_user(token)
            if resp and resp.user:
                return AuthenticatedUser(user_id=str(resp.user.id), email=str(resp.user.email or ""))
        except Exception:
            pass

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or expired authentication token",
    )


def verify_cron_secret(
    x_cron_secret: Optional[str] = Header(default=None, alias="X-Cron-Secret"),
    settings: Settings = Depends(get_settings),
) -> None:
    """Protect scheduled cron routes with constant-time X-Cron-Secret check."""
    if not x_cron_secret or not hmac.compare_digest(x_cron_secret, settings.CRON_SECRET):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing X-Cron-Secret header",
        )

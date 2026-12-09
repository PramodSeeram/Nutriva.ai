"""Family invite verification and local-dev session issuance router."""

from __future__ import annotations

import hmac
import uuid
from typing import Any, Dict

from fastapi import APIRouter, Depends, HTTPException, status

from app.core.auth import AuthenticatedUser, create_dev_jwt, get_current_user
from app.core.config import Settings, get_settings
from app.core.database import NutrivaRepository, get_repo
from app.schemas.nutrition import SessionRequest, VerifyInviteRequest, VerifyInviteResponse

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _check_invite(invite_code: str, settings: Settings) -> bool:
    return hmac.compare_digest(invite_code.strip(), settings.FAMILY_INVITE_CODE.strip())


@router.post("/verify-invite", response_model=VerifyInviteResponse)
def verify_invite(
    payload: VerifyInviteRequest,
    settings: Settings = Depends(get_settings),
) -> VerifyInviteResponse:
    """Constant-time verification of the family invite code."""
    if not _check_invite(payload.invite_code, settings):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid family invite code.",
        )
    return VerifyInviteResponse(valid=True, message="Invite code verified.")


@router.post("/session")
def create_local_session(
    payload: SessionRequest,
    settings: Settings = Depends(get_settings),
    repo: NutrivaRepository = Depends(get_repo),
) -> Dict[str, Any]:
    """Create or load profile and issue signed JWT in local SQLite mode, gated by invite code."""
    if not _check_invite(payload.invite_code, settings):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid family invite code.",
        )

    if settings.use_supabase and settings.ENV == "production":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Use Supabase Auth in cloud production mode.",
        )

    normalized_email = payload.email.strip().lower()
    # Identity is derived from the email only; a client-chosen id would let anyone impersonate another member.
    uid = str(uuid.uuid5(uuid.NAMESPACE_DNS, f"nutriva:{normalized_email}"))

    profile = repo.ensure_profile(user_id=uid, email=normalized_email)
    if payload.full_name and payload.full_name.strip():
        profile = repo.update_profile(uid, {"full_name": payload.full_name.strip()})

    token = create_dev_jwt(user_id=uid, email=normalized_email, settings=settings)
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "id": uid,
            "email": normalized_email,
        },
        "profile": profile,
    }


@router.get("/me")
def get_auth_me(
    user: AuthenticatedUser = Depends(get_current_user),
    repo: NutrivaRepository = Depends(get_repo),
) -> Dict[str, Any]:
    """Return authenticated user identity and persisted profile."""
    profile = repo.ensure_profile(user.user_id, user.email)
    return {
        "user": {"id": user.user_id, "email": user.email},
        "profile": profile,
    }

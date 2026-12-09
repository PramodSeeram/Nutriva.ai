"""Pydantic schemas for bilingual voice STT/TTS, coach chat, and action confirmation."""

from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field

LanguageCode = Literal["en", "te", "tenglish"]


class VoiceChatRequest(BaseModel):
    """Bilingual Telugu/English/Tenglish coach prompt."""

    message: str = Field(..., min_length=1, max_length=2000)
    language: Optional[LanguageCode] = None
    include_tts: bool = True


class VoicePendingAction(BaseModel):
    """Structured action proposed by the coach requiring 1-tap user confirmation."""

    action_type: Literal["log_meal", "log_workout", "log_water", "log_weight", "none"]
    summary: str
    payload: Dict[str, Any] = Field(default_factory=dict)
    requires_confirmation: bool = True


class VoiceChatResponse(BaseModel):
    """Coach response with optional Neural TTS audio and pending confirmation action."""

    reply_text: str
    language: LanguageCode
    audio_base64: Optional[str] = None
    audio_mime_type: Optional[str] = None
    speech_configured: bool = False
    pending_action: Optional[VoicePendingAction] = None
    ai_quota: Optional[Dict[str, int]] = None
    guardrail_notes: List[str] = Field(default_factory=list)


class VoiceConfirmActionRequest(BaseModel):
    """Confirm and persist a voice-parsed meal, workout, water, or weight action."""

    action_type: Literal["log_meal", "log_workout", "log_water", "log_weight"]
    payload: Dict[str, Any] = Field(default_factory=dict)

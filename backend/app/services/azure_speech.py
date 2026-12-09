"""Azure AI Speech SDK integration (te-IN + en-IN STT and Neural TTS) with graceful fallback."""

from __future__ import annotations

import base64
import tempfile
from pathlib import Path
from typing import Any, Dict, Optional

from app.core.config import Settings, get_settings

NEURAL_VOICES: Dict[str, str] = {
    "te": "te-IN-ShrutiNeural",
    "te-male": "te-IN-MohanNeural",
    "te-female": "te-IN-ShrutiNeural",
    "en": "en-IN-NeerjaNeural",
    "en-female": "en-IN-NeerjaNeural",
    "en-male": "en-IN-PrabhatNeural",
    "tenglish": "en-IN-NeerjaNeural",
}


def select_neural_voice(language: str = "en", voice_gender: str = "female") -> str:
    """Resolve Azure Neural voice name for en, te, or tenglish."""
    lang = (language or "en").lower().strip()
    gender = (voice_gender or "female").lower().strip()
    if lang == "te":
        return "te-IN-MohanNeural" if gender == "male" else "te-IN-ShrutiNeural"
    return "en-IN-PrabhatNeural" if gender == "male" else "en-IN-NeerjaNeural"


def transcribe_audio_bytes(
    audio_bytes: bytes,
    language_hint: str = "en",
    settings: Optional[Settings] = None,
) -> Dict[str, Any]:
    """Transcribe audio bytes via Azure Speech SDK (te-IN + en-IN auto-detect) or report unconfigured."""
    cfg = settings or get_settings()
    if not cfg.azure_speech_configured:
        return {
            "transcript": "",
            "language": language_hint if language_hint in ("en", "te", "tenglish") else "en",
            "speech_configured": False,
        }

    import azure.cognitiveservices.speech as speechsdk

    speech_config = speechsdk.SpeechConfig(
        subscription=cfg.AZURE_SPEECH_KEY,
        region=cfg.AZURE_SPEECH_REGION,
    )
    auto_detect = speechsdk.languageconfig.AutoDetectSourceLanguageConfig(
        languages=["te-IN", "en-IN"]
    )

    suffix = ".wav"
    with tempfile.NamedTemporaryFile(suffix=suffix, delete=True) as tmp:
        tmp.write(audio_bytes)
        tmp.flush()
        audio_config = speechsdk.audio.AudioConfig(filename=tmp.name)
        recognizer = speechsdk.SpeechRecognizer(
            speech_config=speech_config,
            auto_detect_source_language_config=auto_detect,
            audio_config=audio_config,
        )
        result = recognizer.recognize_once_async().get()

    detected_lang = language_hint
    try:
        auto_result = speechsdk.AutoDetectSourceLanguageResult(result)
        if auto_result.language and auto_result.language.lower().startswith("te"):
            detected_lang = "te"
        elif auto_result.language and auto_result.language.lower().startswith("en"):
            detected_lang = "tenglish" if language_hint == "tenglish" else "en"
    except Exception:
        pass

    transcript = getattr(result, "text", "") or ""
    return {
        "transcript": transcript.strip(),
        "language": detected_lang,
        "speech_configured": True,
    }


def synthesize_speech_base64(
    text: str,
    language: str = "en",
    voice_gender: str = "female",
    settings: Optional[Settings] = None,
) -> Dict[str, Any]:
    """Synthesize Neural TTS audio (base64 MP3) or return unconfigured fallback."""
    cfg = settings or get_settings()
    if not cfg.azure_speech_configured or not text.strip():
        return {
            "audio_base64": None,
            "audio_mime_type": None,
            "voice_name": select_neural_voice(language, voice_gender),
            "speech_configured": cfg.azure_speech_configured,
        }

    import azure.cognitiveservices.speech as speechsdk

    voice_name = select_neural_voice(language, voice_gender)
    speech_config = speechsdk.SpeechConfig(
        subscription=cfg.AZURE_SPEECH_KEY,
        region=cfg.AZURE_SPEECH_REGION,
    )
    speech_config.speech_synthesis_voice_name = voice_name
    speech_config.set_speech_synthesis_output_format(
        speechsdk.SpeechSynthesisOutputFormat.Audio16Khz32KBitRateMonoMp3
    )

    synthesizer = speechsdk.SpeechSynthesizer(speech_config=speech_config, audio_config=None)
    result = synthesizer.speak_text_async(text).get()
    if result.reason == speechsdk.ResultReason.SynthesizingAudioCompleted and result.audio_data:
        b64 = base64.b64encode(bytes(result.audio_data)).decode("ascii")
        return {
            "audio_base64": b64,
            "audio_mime_type": "audio/mpeg",
            "voice_name": voice_name,
            "speech_configured": True,
        }

    return {
        "audio_base64": None,
        "audio_mime_type": None,
        "voice_name": voice_name,
        "speech_configured": True,
    }

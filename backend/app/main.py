"""FastAPI entrypoint for Nutriva.ai clinical nutrition, strength, and AI coach backend."""

from __future__ import annotations

from typing import Any, Dict

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import get_settings
from app.routers import auth_gate, coach, fitbit, meals, nutrition, scans, voice, workouts

settings = get_settings()

app = FastAPI(
    title="Nutriva.ai API",
    version="1.0.0",
    description="Private family clinical nutrition, mixed lbs/kg strength tracking, and AI health coach.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health", tags=["health"])
def health_check() -> Dict[str, Any]:
    """Liveness probe for Cloud Run, Docker, and local dev."""
    cfg = get_settings()
    return {
        "status": "ok",
        "env": cfg.ENV,
        "database": "supabase" if cfg.use_supabase else "sqlite",
        "azure_openai_configured": cfg.azure_openai_configured,
        "azure_speech_configured": cfg.azure_speech_configured,
    }


app.include_router(auth_gate.router)
app.include_router(nutrition.router)
app.include_router(meals.router)
app.include_router(workouts.router)
app.include_router(voice.router)
app.include_router(scans.router)
app.include_router(fitbit.router)
app.include_router(coach.router)

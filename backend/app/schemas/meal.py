"""Pydantic schemas for NIN/IFCT food lookup, meal analysis, and meal logging."""

from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field


class MealItemInput(BaseModel):
    food_id: Optional[str] = None
    name_en: str = Field(..., min_length=1, max_length=200)
    name_te: str = Field(default="", max_length=200)
    serving_label: str = Field(default="1 serving", max_length=120)
    quantity: float = Field(default=1.0, gt=0.0, le=50.0)
    calories: float = Field(default=0.0, ge=0.0)
    protein_g: float = Field(default=0.0, ge=0.0)
    carbs_g: float = Field(default=0.0, ge=0.0)
    fat_g: float = Field(default=0.0, ge=0.0)
    fiber_g: float = Field(default=0.0, ge=0.0)
    sodium_mg: float = Field(default=0.0, ge=0.0)
    high_sodium: bool = False
    high_sugar: bool = False


class MealAnalyzeRequest(BaseModel):
    description: Optional[str] = Field(default=None, max_length=2000)
    voice_transcript: Optional[str] = Field(default=None, max_length=2000)
    image_base64: Optional[str] = None
    meal_slot: Literal["breakfast", "lunch", "snack", "dinner"] = "lunch"
    oil_level: Literal["none", "low", "medium", "high"] = "low"
    oil_tsp: Optional[float] = Field(default=None, ge=0.0, le=20.0)
    portion_multiplier: float = Field(default=1.0, gt=0.1, le=5.0)
    selected_items: Optional[List[MealItemInput]] = None


class MealGuardrailSummary(BaseModel):
    warnings: List[str] = Field(default_factory=list)
    flagged_high_sodium: List[str] = Field(default_factory=list)
    flagged_high_sugar: List[str] = Field(default_factory=list)
    total_sodium_mg: float = 0.0
    eating_order: Optional[str] = None
    post_meal_walk_mins: int = 0
    medication_rule: str


class MealAnalyzeResponse(BaseModel):
    meal_slot: str
    items: List[Dict[str, Any]]
    oil_level: str
    oil_tsp: float
    oil_calories: float
    oil_fat_g: float
    total_calories: int
    total_protein_g: float
    total_carbs_g: float
    total_fat_g: float
    total_fiber_g: float
    total_sodium_mg: float
    ai_confidence: Literal["high", "medium", "low"] = "high"
    clarifying_question: Optional[str] = None
    guardrails: MealGuardrailSummary


class MealConfirmRequest(BaseModel):
    meal_slot: Literal["breakfast", "lunch", "snack", "dinner"] = "lunch"
    logged_at: Optional[str] = None
    photo_url: Optional[str] = None
    voice_transcript: Optional[str] = None
    items: List[MealItemInput] = Field(..., min_length=1)
    oil_level: Literal["none", "low", "medium", "high"] = "low"
    oil_tsp: Optional[float] = Field(default=None, ge=0.0, le=20.0)
    portion_multiplier: float = Field(default=1.0, gt=0.1, le=5.0)
    ai_confidence: Literal["high", "medium", "low"] = "high"

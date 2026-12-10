"""Pydantic schemas for auth gate, profiles, nutrition plans, and daily metrics."""

from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field


class VerifyInviteRequest(BaseModel):
    invite_code: str = Field(..., min_length=1, max_length=128)


class VerifyInviteResponse(BaseModel):
    valid: bool
    message: str


class SessionRequest(BaseModel):
    invite_code: str = Field(..., min_length=1, max_length=128)
    email: str = Field(..., min_length=3, max_length=254)
    full_name: Optional[str] = Field(default=None, max_length=120)


class MedicalFlagsSchema(BaseModel):
    diabetes: bool = False
    high_bp: bool = False
    thyroid: bool = False
    kidney_issue: bool = False
    joint_pain: bool = False


class ProfileUpdateRequest(BaseModel):
    full_name: Optional[str] = Field(default=None, max_length=120)
    ui_mode: Optional[Literal["pro", "simple"]] = None
    preferred_language: Optional[Literal["en", "te", "tenglish"]] = None
    preferred_weight_unit: Optional[Literal["kg", "lbs"]] = None
    gender: Optional[Literal["male", "female", "other"]] = None
    age: Optional[int] = Field(default=None, ge=10, le=110)
    verified_height_cm: Optional[float] = Field(default=None, ge=100.0, le=240.0)
    current_weight_kg: Optional[float] = Field(default=None, ge=25.0, le=300.0)
    target_weight_kg: Optional[float] = Field(default=None, ge=25.0, le=300.0)
    goal_date: Optional[str] = None
    goal_type: Optional[Literal["recomp", "fat_loss", "muscle_gain", "maintenance", "wellness"]] = None
    diet_type: Optional[Literal["non_veg", "veg", "eggetarian"]] = None
    monthly_budget_inr: Optional[int] = Field(default=None, ge=1000, le=200000)
    activity_level: Optional[Literal["sedentary", "light", "moderate", "active", "very_active"]] = None
    medical_flags: Optional[MedicalFlagsSchema] = None
    daily_calorie_target: Optional[int] = Field(default=None, ge=1200, le=6000)
    daily_protein_target_g: Optional[int] = Field(default=None, ge=20, le=400)
    daily_carbs_target_g: Optional[int] = Field(default=None, ge=20, le=800)
    daily_fat_target_g: Optional[int] = Field(default=None, ge=20, le=250)
    daily_steps_target: Optional[int] = Field(default=None, ge=1000, le=50000)


class NutritionPlanRequest(BaseModel):
    weight_kg: Optional[float] = Field(default=None, ge=25.0, le=300.0)
    verified_height_cm: Optional[float] = Field(default=None, ge=100.0, le=240.0)
    age: Optional[int] = Field(default=None, ge=10, le=110)
    gender: Optional[Literal["male", "female", "other"]] = None
    activity_level: Optional[Literal["sedentary", "light", "moderate", "active", "very_active"]] = None
    goal_type: Optional[Literal["recomp", "fat_loss", "muscle_gain", "maintenance", "wellness"]] = None
    target_weight_kg: Optional[float] = Field(default=None, ge=25.0, le=300.0)
    goal_date: Optional[str] = None
    medical_flags: Optional[MedicalFlagsSchema] = None
    custom_calorie_override: Optional[int] = Field(default=None, ge=800, le=6000)


class NutritionPlanResponse(BaseModel):
    true_bmi: float
    bmr: int
    tdee: int
    daily_calorie_target: int
    daily_protein_target_g: int
    daily_carbs_target_g: int
    daily_fat_target_g: int
    daily_steps_target: int
    bmr_method: str = "mifflin_st_jeor"
    lean_mass_kg: Optional[float] = None
    body_fat_percent: Optional[float] = None
    allow_creatine: bool
    doctor_clearance_required: bool
    eating_order: Optional[str] = None
    post_meal_walk_mins: int = 0
    warnings: List[str] = Field(default_factory=list)
    directives: List[str] = Field(default_factory=list)
    medication_rule: str
    safety_bounds: Dict[str, Any]
    profile: Optional[Dict[str, Any]] = None


class DailyMetricUpsertRequest(BaseModel):
    metric_date: Optional[str] = None
    morning_weight_kg: Optional[float] = Field(default=None, ge=25.0, le=300.0)
    water_liters: Optional[float] = Field(default=None, ge=0.0, le=15.0)
    water_delta_liters: Optional[float] = Field(default=None, ge=-5.0, le=5.0)
    steps: Optional[int] = Field(default=None, ge=0, le=100000)
    sleep_hours: Optional[float] = Field(default=None, ge=0.0, le=24.0)
    resting_hr: Optional[int] = Field(default=None, ge=30, le=220)
    active_calories: Optional[int] = Field(default=None, ge=0, le=10000)
    creatine_taken: Optional[bool] = None


class RecipeRequest(BaseModel):
    ingredients: str = Field(..., min_length=2, max_length=500)

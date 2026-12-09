"""Pydantic schemas for gym machines, workout splits, set logging, and progress."""

from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field

WeightUnit = Literal["lbs", "kg"]
LoadMode = Literal["per_side", "total_added", "pin_stack", "bodyweight_assist", "cardio"]
SetType = Literal["warmup", "working", "dropset", "failure"]
BodyRegion = Literal["upper", "lower", "cardio", "mobility"]


class WorkoutSetInput(BaseModel):
    """Single set logged on the gym floor in either lbs or kg."""

    set_number: int = Field(default=1, ge=1)
    set_type: SetType = "working"
    entered_weight: float = Field(default=0.0, ge=0.0)
    entered_unit: WeightUnit = "kg"
    reps: int = Field(default=0, ge=0, le=500)
    rpe: Optional[float] = Field(default=None, ge=1.0, le=10.0)
    completed: bool = True


class WorkoutSetComputed(WorkoutSetInput):
    """Dual-value normalized set with canonical kg metrics and PR flag."""

    normalized_added_kg: float
    total_effective_kg: float
    estimated_1rm_kg: float
    volume_kg: float
    is_pr: bool = False


class MachineOut(BaseModel):
    """Gym machine or exercise definition with anatomical muscle targets."""

    id: str
    name: str
    brand: str = "Custom"
    body_region: BodyRegion = "upper"
    load_mode: LoadMode = "total_added"
    default_unit: WeightUnit = "kg"
    start_weight_lbs: float = 0.0
    start_weight_kg: float = 0.0
    high_impact: bool = False
    axial_load: bool = False
    qr_nfc: bool = False
    primary_muscles: List[str] = Field(default_factory=list)
    secondary_muscles: List[str] = Field(default_factory=list)
    is_custom: bool = False


class PlanExerciseItem(BaseModel):
    """Exercise configuration inside a weekly split day."""

    machine_id: str
    exercise_name: str
    default_unit: WeightUnit = "kg"
    load_mode: LoadMode = "total_added"
    include_start_weight: bool = True
    target_sets: int = Field(default=3, ge=1, le=20)
    target_rep_min: int = Field(default=8, ge=1, le=100)
    target_rep_max: int = Field(default=12, ge=1, le=100)
    rest_seconds: int = Field(default=90, ge=0, le=600)
    notes: str = ""


class WorkoutPlanUpsertRequest(BaseModel):
    """Create or update a weekly workout split plan."""

    id: Optional[str] = None
    name: str = Field(min_length=1, max_length=120)
    is_active: bool = True
    days: Dict[str, Any] = Field(default_factory=dict)


class WorkoutSessionLogRequest(BaseModel):
    """Log an exercise session with mixed lbs/kg sets."""

    plan_id: Optional[str] = None
    day_key: str = "adhoc"
    logged_at: Optional[str] = None
    machine_id: str = Field(min_length=1)
    exercise_name: str = Field(min_length=1)
    input_unit: WeightUnit = "kg"
    load_mode: Optional[LoadMode] = None
    include_start_weight: bool = True
    bilateral: bool = True
    sets: List[WorkoutSetInput] = Field(default_factory=list)
    duration_mins: int = Field(default=0, ge=0)
    cardio_metrics: Optional[Dict[str, Any]] = None
    notes: str = ""
    source: str = "manual"


class ExternalWorkoutSyncRequest(BaseModel):
    """Ingest external workout from Android Health Connect or Life Fitness QR/NFC."""

    source: Literal["health_connect", "life_fitness_qr", "panatta_nfc", "manual_import"] = "health_connect"
    machine_id: Optional[str] = None
    qr_nfc_payload: Optional[str] = None
    exercise_name: str = Field(min_length=1)
    logged_at: Optional[str] = None
    input_unit: WeightUnit = "kg"
    load_mode: Optional[LoadMode] = None
    include_start_weight: bool = True
    bilateral: bool = True
    sets: List[WorkoutSetInput] = Field(default_factory=list)
    duration_mins: int = Field(default=0, ge=0)
    cardio_metrics: Optional[Dict[str, Any]] = None
    notes: str = ""

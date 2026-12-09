"""Pydantic schemas for ACCUNIQ BC380 body composition OCR and deterministic height override."""

from __future__ import annotations

from typing import Any, Dict, Optional
from pydantic import BaseModel, Field


class AccuniqAnalyzeRequest(BaseModel):
    """Request to parse an ACCUNIQ BC380 result sheet image or structured values."""

    image_base64: Optional[str] = None
    scan_date: Optional[str] = None
    machine_model: str = "ACCUNIQ BC380"
    scanned_height_cm: Optional[float] = Field(default=None, gt=50.0, le=260.0)
    weight_kg: Optional[float] = Field(default=None, gt=10.0, le=400.0)
    smm_kg: Optional[float] = Field(default=None, ge=0.0, le=200.0)
    body_fat_mass_kg: Optional[float] = Field(default=None, ge=0.0, le=250.0)
    pbf_percent: Optional[float] = Field(default=None, ge=0.0, le=80.0)
    fat_free_mass_kg: Optional[float] = None
    total_body_water_l: Optional[float] = None
    protein_kg: Optional[float] = None
    minerals_kg: Optional[float] = None
    visceral_fat_level: Optional[float] = None
    visceral_fat_area_cm2: Optional[float] = None
    visceral_fat_mass_kg: Optional[float] = None
    abdominal_circ_cm: Optional[float] = None
    whr: Optional[float] = None
    ecw_ratio: Optional[float] = None
    scan_bmi: Optional[float] = None
    scan_bmr: Optional[int] = None
    total_score: Optional[float] = None
    bio_age: Optional[int] = None
    segmental_data: Dict[str, Any] = Field(default_factory=dict)


class AccuniqSaveRequest(BaseModel):
    """Validated ACCUNIQ BC380 scan payload to persist with verified height overrides."""

    scan_date: str
    machine_model: str = "ACCUNIQ BC380"
    scanned_height_cm: Optional[float] = Field(default=None, gt=50.0, le=260.0)
    weight_kg: float = Field(..., gt=10.0, le=400.0)
    smm_kg: float = Field(..., ge=0.0, le=200.0)
    body_fat_mass_kg: Optional[float] = Field(default=None, ge=0.0, le=250.0)
    pbf_percent: float = Field(..., ge=0.0, le=80.0)
    fat_free_mass_kg: Optional[float] = None
    total_body_water_l: Optional[float] = None
    protein_kg: Optional[float] = None
    minerals_kg: Optional[float] = None
    visceral_fat_level: Optional[float] = None
    visceral_fat_area_cm2: Optional[float] = None
    visceral_fat_mass_kg: Optional[float] = None
    abdominal_circ_cm: Optional[float] = None
    whr: Optional[float] = None
    ecw_ratio: Optional[float] = None
    scan_bmi: Optional[float] = None
    scan_bmr: Optional[int] = None
    total_score: Optional[float] = None
    bio_age: Optional[int] = None
    segmental_data: Dict[str, Any] = Field(default_factory=dict)
    image_url: Optional[str] = None

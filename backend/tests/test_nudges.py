"""Nudges follow the member's language, diet and medical flags."""

from __future__ import annotations

from app.services.habit_memory import daily_water_target_l, generate_user_nudges


def _by_category(nudges):
    return {n["category"]: n for n in nudges}


def test_water_target_scales_with_weight_and_is_clamped():
    assert daily_water_target_l(70) == 2.5
    assert daily_water_target_l(40) == 2.0
    assert daily_water_target_l(140) == 4.0


def test_telugu_vegetarian_parent_gets_telugu_veg_protein_tip(repo):
    repo.ensure_profile("amma", "amma@family.local")
    repo.update_profile("amma", {"preferred_language": "te", "diet_type": "veg", "current_weight_kg": 62})
    nudges = _by_category(generate_user_nudges(repo, "amma"))
    assert "పనీర్" in nudges["protein"]["message"] and "చికెన్" not in nudges["protein"]["message"]
    assert "2.2" in nudges["hydration"]["message"]  # 62 kg * 35 ml


def test_kidney_flag_suppresses_water_and_protein_pushes(repo):
    repo.ensure_profile("nanna", "nanna@family.local")
    repo.update_profile("nanna", {"medical_flags": {"kidney_issue": True}})
    categories = _by_category(generate_user_nudges(repo, "nanna"))
    assert "hydration" not in categories and "protein" not in categories

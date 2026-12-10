"""Step-by-step recipes from the ingredients a user has, fitted to their diet and remaining targets."""

from __future__ import annotations

import json
import re
from functools import lru_cache
from pathlib import Path
from typing import Any, Dict, List, Literal

from pydantic import BaseModel, Field

from app.core.config import Settings
from app.core.database import NutrivaRepository
from app.core.rate_limit import check_and_increment_ai_quota
from app.services.azure_openai import build_azure_openai_client

RECIPES_PATH = Path(__file__).resolve().parents[1] / "data" / "recipes.json"

# Common Telugu/Hindi names mapped to the English words used in recipes.json.
SYNONYMS = {
    "egg": "eggs", "guddu": "eggs", "guddulu": "eggs", "anda": "eggs",
    "kodi": "chicken", "murgi": "chicken", "chepa": "fish", "meen": "fish",
    "ullipaya": "onion", "pyaz": "onion", "tamata": "tomato", "tamatar": "tomato",
    "palak": "spinach", "palakura": "spinach", "dahi": "curd", "perugu": "curd", "yogurt": "curd",
    "chickpeas": "chana", "senagalu": "chana", "meal maker": "soya chunks", "soya": "soya chunks",
    "shimla mirch": "capsicum", "bell pepper": "capsicum", "annam": "rice", "biyyam": "rice",
    "pesalu": "moong dal", "moong": "moong dal", "nimmakaya": "lemon", "keera": "cucumber",
    "allam vellulli": "ginger garlic", "ginger": "ginger garlic", "vellulli": "garlic",
}


def parse_ingredients(text: str) -> List[str]:
    parts = re.split(r"[,\n;]+|\band\b|\+", text.lower())
    out = []
    for p in parts:
        p = re.sub(r"[^a-z\s]", " ", p).strip()
        p = re.sub(r"\s+", " ", p)
        if p:
            out.append(SYNONYMS.get(p, p))
    return out


@lru_cache(maxsize=1)
def load_recipes() -> List[Dict[str, Any]]:
    return json.loads(RECIPES_PATH.read_text(encoding="utf-8"))


def _diet_ok(recipe_diet: str, diet_type: str) -> bool:
    if diet_type == "non_veg":
        return True
    if diet_type == "eggetarian":
        return recipe_diet != "non_veg"
    return recipe_diet == "veg"


def _has(have: List[str], need: str) -> bool:
    return any(need in h or h in need for h in have)


def match_recipes(text: str, diet_type: str, limit: int = 4) -> List[Dict[str, Any]]:
    """Built-in recipes ranked by how many of their main ingredients the user has."""
    have = parse_ingredients(text)
    ranked = []
    for r in load_recipes():
        if not _diet_ok(r["diet"], diet_type):
            continue
        names = [i[0] for i in r["ingredients"]]
        found = [n for n in names if _has(have, n)]
        # The first ingredient is the dish's base; without it the recipe is not this dish.
        if not found or names[0] not in found:
            continue
        ranked.append((len(found) / len(names), r, [n for n in names if n not in found]))
    ranked.sort(key=lambda t: t[0], reverse=True)
    return [
        {
            "title": r["title"],
            "time_mins": r["time_mins"],
            "servings": r["servings"],
            "ingredients": [{"item": n, "quantity": q} for n, q in r["ingredients"]],
            "steps": r["steps"],
            "per_serving": r["per_serving"],
            "missing": missing,
        }
        for _, r, missing in ranked[:limit]
    ]


class _Ingredient(BaseModel):
    item: str
    quantity: str


class _Macros(BaseModel):
    calories: int
    protein_g: int
    carbs_g: int
    fat_g: int


class _Recipe(BaseModel):
    title: str
    time_mins: int
    servings: int
    ingredients: List[_Ingredient]
    steps: List[str]
    per_serving: _Macros
    missing: List[str] = Field(default_factory=list)


class _RecipeOutput(BaseModel):
    recipes: List[_Recipe]


DIET_RULE = {
    "veg": "Strictly vegetarian: no meat, fish, seafood or eggs.",
    "eggetarian": "Vegetarian plus eggs: no meat, fish or seafood.",
    "non_veg": "Any Indian home ingredients are fine.",
}


async def suggest_recipes(
    *,
    repo: NutrivaRepository,
    user_id: str,
    ingredients_text: str,
    diet_type: str,
    remaining_kcal: int,
    remaining_protein_g: int,
    medical_flags: Dict[str, Any],
    language: str,
    settings: Settings,
) -> Dict[str, Any]:
    if not settings.azure_openai_configured:
        return {"recipes": match_recipes(ingredients_text, diet_type), "source": "built_in"}

    quota = check_and_increment_ai_quota(repo=repo, user_id=user_id, preferred_language=language, settings=settings)
    flags = [k for k, v in medical_flags.items() if v is True]
    lang_rule: Literal["English", "Telugu"] = "Telugu" if language == "te" else "English"
    system = (
        "You are an Indian home-cooking nutrition coach. Suggest 2 or 3 simple recipes that use ONLY the "
        "ingredients the user lists plus pantry basics (salt, oil, water, common Indian spices, curry leaves). "
        "Anything else goes in 'missing' and must be optional. "
        f"{DIET_RULE.get(diet_type, DIET_RULE['veg'])} "
        f"Aim one serving at about {max(200, remaining_kcal // 2)} kcal or less, with as much protein as the "
        f"ingredients allow (the user still needs {remaining_protein_g} g protein today). "
        f"Health flags to respect: {', '.join(flags) or 'none'} (low salt for hypertension, low sugar and "
        "low refined carbs for diabetes, moderate protein for kidney issues). "
        "Steps are short, numbered actions with times and heat levels. Macros are honest estimates per serving. "
        f"Write titles, ingredients and steps in {lang_rule}."
    )
    client = build_azure_openai_client(settings)
    completion = await client.beta.chat.completions.parse(
        model=settings.AZURE_OPENAI_DEPLOYMENT_MINI,
        messages=[{"role": "system", "content": system}, {"role": "user", "content": f"I have: {ingredients_text}"}],
        response_format=_RecipeOutput,
        temperature=0.4,
    )
    parsed = completion.choices[0].message.parsed
    if parsed is None or not parsed.recipes:
        return {"recipes": match_recipes(ingredients_text, diet_type), "source": "built_in", "quota": quota}
    return {"recipes": [r.model_dump() for r in parsed.recipes], "source": "ai", "quota": quota}

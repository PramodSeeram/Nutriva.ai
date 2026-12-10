from app.services.recipes import match_recipes, parse_ingredients


def test_parses_telugu_and_hindi_names():
    assert parse_ingredients("guddulu, ullipaya and tamata") == ["eggs", "onion", "tomato"]


def test_veg_user_never_gets_egg_or_meat_recipes():
    titles = [r["title"] for r in match_recipes("eggs, chicken, onion, tomato, paneer", "veg")]
    assert titles and all("egg" not in t.lower() and "chicken" not in t.lower() for t in titles)


def test_best_match_first_and_missing_listed():
    recipes = match_recipes("chicken, onion, capsicum", "non_veg")
    assert recipes[0]["title"] == "Pepper chicken stir-fry"
    assert recipes[0]["missing"] == ["ginger garlic"]
    assert recipes[0]["steps"]

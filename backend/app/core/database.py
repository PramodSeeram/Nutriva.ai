"""Dual database adapter: Supabase PostgreSQL in cloud or SQLite in local dev/tests."""

from __future__ import annotations

import json
import sqlite3
import uuid
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional
from zoneinfo import ZoneInfo

from app.core.config import Settings, get_settings

IST = ZoneInfo("Asia/Kolkata")


def now_utc_iso() -> str:
    """Return current UTC ISO timestamp."""
    return datetime.now(timezone.utc).isoformat()


def today_ist() -> date:
    """Return current date in Asia/Kolkata."""
    return datetime.now(IST).date()


def ist_date_str(raw_iso: str) -> str:
    """IST calendar date (YYYY-MM-DD) of a stored UTC/offset ISO timestamp."""
    try:
        dt = datetime.fromisoformat(raw_iso.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(IST).date().isoformat()
    except ValueError:
        return raw_iso[:10]


class NutrivaRepository:
    """Unified user-scoped relational store backed by Supabase or SQLite."""

    def __init__(self, settings: Optional[Settings] = None, sqlite_path: Optional[str] = None) -> None:
        self.settings = settings or get_settings()
        self._supabase = None
        if self.settings.use_supabase and sqlite_path is None:
            from supabase import create_client

            self._supabase = create_client(
                self.settings.SUPABASE_URL,
                self.settings.SUPABASE_SERVICE_ROLE_KEY,
            )
            self._sqlite_path = None
        else:
            db_path = sqlite_path or self.settings.LOCAL_DB_PATH
            self._sqlite_path = str(Path(db_path))
            self._init_sqlite()

    def _connect(self) -> sqlite3.Connection:
        assert self._sqlite_path is not None
        conn = sqlite3.connect(self._sqlite_path, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON;")
        return conn

    def _init_sqlite(self) -> None:
        with self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS profiles (
                    id TEXT PRIMARY KEY,
                    email TEXT DEFAULT '',
                    full_name TEXT NOT NULL DEFAULT '',
                    ui_mode TEXT NOT NULL DEFAULT 'pro',
                    preferred_language TEXT NOT NULL DEFAULT 'en',
                    preferred_weight_unit TEXT NOT NULL DEFAULT 'kg',
                    gender TEXT NOT NULL DEFAULT 'male',
                    age INTEGER NOT NULL DEFAULT 30,
                    verified_height_cm REAL NOT NULL DEFAULT 170,
                    current_weight_kg REAL NOT NULL DEFAULT 70,
                    target_weight_kg REAL NOT NULL DEFAULT 70,
                    goal_date TEXT,
                    goal_type TEXT NOT NULL DEFAULT 'recomp',
                    diet_type TEXT NOT NULL DEFAULT 'non_veg',
                    monthly_budget_inr INTEGER NOT NULL DEFAULT 10000,
                    activity_level TEXT NOT NULL DEFAULT 'moderate',
                    medical_flags TEXT NOT NULL DEFAULT '{"diabetes": false, "high_bp": false, "thyroid": false, "kidney_issue": false, "joint_pain": false}',
                    daily_calorie_target INTEGER NOT NULL DEFAULT 2100,
                    daily_protein_target_g INTEGER NOT NULL DEFAULT 150,
                    daily_carbs_target_g INTEGER NOT NULL DEFAULT 210,
                    daily_fat_target_g INTEGER NOT NULL DEFAULT 65,
                    daily_steps_target INTEGER NOT NULL DEFAULT 9000,
                    push_subscription TEXT,
                    onboarded_at TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS workout_plans (
                    id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    name TEXT NOT NULL,
                    is_active INTEGER NOT NULL DEFAULT 1,
                    days TEXT NOT NULL DEFAULT '{}',
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS workout_logs (
                    id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    plan_id TEXT,
                    day_key TEXT NOT NULL DEFAULT 'adhoc',
                    logged_at TEXT NOT NULL,
                    machine_id TEXT NOT NULL,
                    exercise_name TEXT NOT NULL,
                    input_unit TEXT NOT NULL DEFAULT 'kg',
                    load_mode TEXT NOT NULL DEFAULT 'total_added',
                    include_start_weight INTEGER NOT NULL DEFAULT 1,
                    sets TEXT NOT NULL DEFAULT '[]',
                    total_working_sets INTEGER NOT NULL DEFAULT 0,
                    total_volume_kg REAL NOT NULL DEFAULT 0,
                    best_set_weight_kg REAL NOT NULL DEFAULT 0,
                    estimated_1rm_kg REAL NOT NULL DEFAULT 0,
                    duration_mins INTEGER NOT NULL DEFAULT 0,
                    cardio_metrics TEXT,
                    notes TEXT NOT NULL DEFAULT '',
                    source TEXT NOT NULL DEFAULT 'manual',
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS bci_scans (
                    id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    scan_date TEXT NOT NULL,
                    machine_model TEXT NOT NULL DEFAULT 'ACCUNIQ BC380',
                    scanned_height_cm REAL,
                    weight_kg REAL NOT NULL,
                    smm_kg REAL NOT NULL,
                    body_fat_mass_kg REAL NOT NULL,
                    pbf_percent REAL NOT NULL,
                    fat_free_mass_kg REAL,
                    total_body_water_l REAL,
                    protein_kg REAL,
                    minerals_kg REAL,
                    visceral_fat_level REAL,
                    visceral_fat_area_cm2 REAL,
                    visceral_fat_mass_kg REAL,
                    abdominal_circ_cm REAL,
                    whr REAL,
                    ecw_ratio REAL,
                    scan_bmi REAL,
                    adjusted_bmi REAL,
                    scan_bmr INTEGER,
                    adjusted_bmr INTEGER,
                    total_score REAL,
                    bio_age INTEGER,
                    segmental_data TEXT NOT NULL DEFAULT '{}',
                    image_url TEXT,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS meal_logs (
                    id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    logged_at TEXT NOT NULL,
                    meal_slot TEXT NOT NULL DEFAULT 'lunch',
                    photo_url TEXT,
                    voice_transcript TEXT,
                    items TEXT NOT NULL DEFAULT '[]',
                    oil_level TEXT NOT NULL DEFAULT 'low',
                    oil_tsp REAL NOT NULL DEFAULT 0.5,
                    total_calories INTEGER NOT NULL DEFAULT 0,
                    total_protein_g REAL NOT NULL DEFAULT 0,
                    total_carbs_g REAL NOT NULL DEFAULT 0,
                    total_fat_g REAL NOT NULL DEFAULT 0,
                    ai_confidence TEXT NOT NULL DEFAULT 'high',
                    user_confirmed INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS daily_metrics (
                    id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    metric_date TEXT NOT NULL,
                    morning_weight_kg REAL,
                    water_liters REAL NOT NULL DEFAULT 0,
                    steps INTEGER NOT NULL DEFAULT 0,
                    sleep_hours REAL,
                    resting_hr INTEGER,
                    active_calories INTEGER NOT NULL DEFAULT 0,
                    creatine_taken INTEGER NOT NULL DEFAULT 0,
                    fitbit_synced_at TEXT,
                    created_at TEXT NOT NULL,
                    UNIQUE (user_id, metric_date)
                );

                CREATE TABLE IF NOT EXISTS user_coach_memory (
                    user_id TEXT PRIMARY KEY,
                    habit_summary TEXT NOT NULL DEFAULT '',
                    estimated_real_tdee INTEGER,
                    last_calorie_adjustment_at TEXT,
                    daily_ai_calls_count INTEGER NOT NULL DEFAULT 0,
                    daily_ai_calls_date TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS fitbit_tokens (
                    user_id TEXT PRIMARY KEY,
                    fitbit_user_id TEXT NOT NULL,
                    access_token TEXT NOT NULL,
                    refresh_token TEXT NOT NULL,
                    expires_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );
                """
            )
            profile_cols = {r[1] for r in conn.execute("PRAGMA table_info(profiles)")}
            if "onboarded_at" not in profile_cols:
                conn.execute("ALTER TABLE profiles ADD COLUMN onboarded_at TEXT")
                # Profiles created before the gate were filled in by hand already.
                conn.execute("UPDATE profiles SET onboarded_at = updated_at WHERE full_name != ''")

    @staticmethod
    def _decode_row(row: Optional[sqlite3.Row], json_fields: List[str], bool_fields: Optional[List[str]] = None) -> Optional[Dict[str, Any]]:
        if row is None:
            return None
        data = dict(row)
        for field in json_fields:
            if field in data and isinstance(data[field], str):
                data[field] = json.loads(data[field])
        if bool_fields:
            for field in bool_fields:
                if field in data and data[field] is not None:
                    data[field] = bool(data[field])
        return data

    # --- Profiles ---
    def ensure_profile(self, user_id: str, email: str = "") -> Dict[str, Any]:
        existing = self.get_profile(user_id)
        if existing:
            return existing
        from app.services.calculator import compute_daily_targets

        now = now_utc_iso()
        # Placeholder stats only keep the math defined; onboarded_at stays NULL until the person enters their own.
        seed = {"weight_kg": 70.0, "verified_height_cm": 170.0, "age": 30, "gender": "male", "activity_level": "moderate", "goal_type": "maintenance"}
        targets = compute_daily_targets(**seed)
        default_profile = {
            "id": user_id,
            "full_name": "",
            "ui_mode": "pro",
            "preferred_language": "en",
            "preferred_weight_unit": "kg",
            "gender": seed["gender"],
            "age": seed["age"],
            "verified_height_cm": seed["verified_height_cm"],
            "current_weight_kg": seed["weight_kg"],
            "target_weight_kg": seed["weight_kg"],
            "goal_date": None,
            "goal_type": seed["goal_type"],
            "diet_type": "veg",
            "monthly_budget_inr": 0,
            "activity_level": seed["activity_level"],
            "medical_flags": {
                "diabetes": False,
                "high_bp": False,
                "thyroid": False,
                "kidney_issue": False,
                "joint_pain": False,
            },
            "daily_calorie_target": targets["daily_calorie_target"],
            "daily_protein_target_g": targets["daily_protein_target_g"],
            "daily_carbs_target_g": targets["daily_carbs_target_g"],
            "daily_fat_target_g": targets["daily_fat_target_g"],
            "daily_steps_target": targets["daily_steps_target"],
            "push_subscription": None,
        }
        if self._supabase is not None:
            res = self._supabase.table("profiles").upsert(default_profile).execute()
            return res.data[0]
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO profiles (
                    id, email, full_name, ui_mode, preferred_language, preferred_weight_unit,
                    gender, age, verified_height_cm, current_weight_kg, target_weight_kg,
                    goal_date, goal_type, diet_type, monthly_budget_inr, activity_level,
                    medical_flags, daily_calorie_target, daily_protein_target_g,
                    daily_carbs_target_g, daily_fat_target_g, daily_steps_target,
                    push_subscription, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    user_id,
                    email,
                    default_profile["full_name"],
                    default_profile["ui_mode"],
                    default_profile["preferred_language"],
                    default_profile["preferred_weight_unit"],
                    default_profile["gender"],
                    default_profile["age"],
                    default_profile["verified_height_cm"],
                    default_profile["current_weight_kg"],
                    default_profile["target_weight_kg"],
                    default_profile["goal_date"],
                    default_profile["goal_type"],
                    default_profile["diet_type"],
                    default_profile["monthly_budget_inr"],
                    default_profile["activity_level"],
                    json.dumps(default_profile["medical_flags"]),
                    default_profile["daily_calorie_target"],
                    default_profile["daily_protein_target_g"],
                    default_profile["daily_carbs_target_g"],
                    default_profile["daily_fat_target_g"],
                    default_profile["daily_steps_target"],
                    None,
                    now,
                    now,
                ),
            )
        return self.get_profile(user_id)  # type: ignore[return-value]

    def get_profile(self, user_id: str) -> Optional[Dict[str, Any]]:
        if self._supabase is not None:
            res = self._supabase.table("profiles").select("*").eq("id", user_id).execute()
            return res.data[0] if res.data else None
        with self._connect() as conn:
            row = conn.execute("SELECT * FROM profiles WHERE id = ?", (user_id,)).fetchone()
            return self._decode_row(row, ["medical_flags", "push_subscription"])

    def update_profile(self, user_id: str, updates: Dict[str, Any]) -> Dict[str, Any]:
        self.ensure_profile(user_id)
        allowed = {
            "full_name",
            "ui_mode",
            "preferred_language",
            "preferred_weight_unit",
            "gender",
            "age",
            "verified_height_cm",
            "current_weight_kg",
            "target_weight_kg",
            "goal_date",
            "goal_type",
            "diet_type",
            "monthly_budget_inr",
            "activity_level",
            "medical_flags",
            "daily_calorie_target",
            "daily_protein_target_g",
            "daily_carbs_target_g",
            "daily_fat_target_g",
            "daily_steps_target",
            "push_subscription",
            "onboarded_at",
        }
        filtered = {k: v for k, v in updates.items() if k in allowed and v is not None}
        if not filtered:
            return self.get_profile(user_id)  # type: ignore[return-value]
        if self._supabase is not None:
            res = self._supabase.table("profiles").update(filtered).eq("id", user_id).execute()
            return res.data[0]
        filtered["updated_at"] = now_utc_iso()
        cols = []
        vals: List[Any] = []
        for k, v in filtered.items():
            cols.append(f"{k} = ?")
            vals.append(json.dumps(v) if k in ("medical_flags", "push_subscription") else v)
        vals.append(user_id)
        with self._connect() as conn:
            conn.execute(f"UPDATE profiles SET {', '.join(cols)} WHERE id = ?", vals)
        return self.get_profile(user_id)  # type: ignore[return-value]

    def list_all_profiles(self) -> List[Dict[str, Any]]:
        if self._supabase is not None:
            res = self._supabase.table("profiles").select("*").execute()
            return res.data or []
        with self._connect() as conn:
            rows = conn.execute("SELECT * FROM profiles").fetchall()
            return [self._decode_row(r, ["medical_flags", "push_subscription"]) for r in rows if r]  # type: ignore[misc]

    # --- Coach Memory & Rate Limit ---
    def get_coach_memory(self, user_id: str) -> Dict[str, Any]:
        self.ensure_profile(user_id)
        today_str = today_ist().isoformat()
        if self._supabase is not None:
            res = self._supabase.table("user_coach_memory").select("*").eq("user_id", user_id).execute()
            if res.data:
                return res.data[0]
            row = {
                "user_id": user_id,
                "habit_summary": "",
                "estimated_real_tdee": None,
                "last_calorie_adjustment_at": None,
                "daily_ai_calls_count": 0,
                "daily_ai_calls_date": today_str,
            }
            ins = self._supabase.table("user_coach_memory").upsert(row).execute()
            return ins.data[0]
        with self._connect() as conn:
            row = conn.execute("SELECT * FROM user_coach_memory WHERE user_id = ?", (user_id,)).fetchone()
            if row is not None:
                return dict(row)
            now = now_utc_iso()
            conn.execute(
                """
                INSERT INTO user_coach_memory (
                    user_id, habit_summary, estimated_real_tdee, last_calorie_adjustment_at,
                    daily_ai_calls_count, daily_ai_calls_date, updated_at
                ) VALUES (?, '', NULL, NULL, 0, ?, ?)
                """,
                (user_id, today_str, now),
            )
            row = conn.execute("SELECT * FROM user_coach_memory WHERE user_id = ?", (user_id,)).fetchone()
            return dict(row)  # type: ignore[arg-type]

    def update_coach_memory(self, user_id: str, updates: Dict[str, Any]) -> Dict[str, Any]:
        self.get_coach_memory(user_id)
        allowed = {
            "habit_summary",
            "estimated_real_tdee",
            "last_calorie_adjustment_at",
            "daily_ai_calls_count",
            "daily_ai_calls_date",
        }
        filtered = {k: v for k, v in updates.items() if k in allowed}
        if not filtered:
            return self.get_coach_memory(user_id)
        if self._supabase is not None:
            res = self._supabase.table("user_coach_memory").update(filtered).eq("user_id", user_id).execute()
            return res.data[0]
        filtered["updated_at"] = now_utc_iso()
        cols = [f"{k} = ?" for k in filtered]
        vals = list(filtered.values()) + [user_id]
        with self._connect() as conn:
            conn.execute(f"UPDATE user_coach_memory SET {', '.join(cols)} WHERE user_id = ?", vals)
        return self.get_coach_memory(user_id)

    # --- Meal Logs ---
    def create_meal_log(self, user_id: str, payload: Dict[str, Any]) -> Dict[str, Any]:
        self.ensure_profile(user_id)
        row_id = str(uuid.uuid4())
        now = now_utc_iso()
        row = {
            "id": row_id,
            "user_id": user_id,
            "logged_at": payload.get("logged_at") or now,
            "meal_slot": payload.get("meal_slot", "lunch"),
            "photo_url": payload.get("photo_url"),
            "voice_transcript": payload.get("voice_transcript"),
            "items": payload.get("items", []),
            "oil_level": payload.get("oil_level", "low"),
            "oil_tsp": float(payload.get("oil_tsp", 0.5)),
            "total_calories": int(payload.get("total_calories", 0)),
            "total_protein_g": float(payload.get("total_protein_g", 0)),
            "total_carbs_g": float(payload.get("total_carbs_g", 0)),
            "total_fat_g": float(payload.get("total_fat_g", 0)),
            "ai_confidence": payload.get("ai_confidence", "high"),
            "user_confirmed": bool(payload.get("user_confirmed", True)),
        }
        if self._supabase is not None:
            res = self._supabase.table("meal_logs").insert(row).execute()
            return res.data[0]
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO meal_logs (
                    id, user_id, logged_at, meal_slot, photo_url, voice_transcript,
                    items, oil_level, oil_tsp, total_calories, total_protein_g,
                    total_carbs_g, total_fat_g, ai_confidence, user_confirmed, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    row["id"],
                    user_id,
                    row["logged_at"],
                    row["meal_slot"],
                    row["photo_url"],
                    row["voice_transcript"],
                    json.dumps(row["items"]),
                    row["oil_level"],
                    row["oil_tsp"],
                    row["total_calories"],
                    row["total_protein_g"],
                    row["total_carbs_g"],
                    row["total_fat_g"],
                    row["ai_confidence"],
                    1 if row["user_confirmed"] else 0,
                    now,
                ),
            )
            saved = conn.execute("SELECT * FROM meal_logs WHERE id = ?", (row_id,)).fetchone()
            return self._decode_row(saved, ["items"], ["user_confirmed"])  # type: ignore[return-value]

    def list_meal_logs(self, user_id: str, since_iso: Optional[str] = None, limit: int = 100) -> List[Dict[str, Any]]:
        if self._supabase is not None:
            q = self._supabase.table("meal_logs").select("*").eq("user_id", user_id).order("logged_at", desc=True).limit(limit)
            if since_iso:
                q = q.gte("logged_at", since_iso)
            return q.execute().data or []
        with self._connect() as conn:
            if since_iso:
                rows = conn.execute(
                    "SELECT * FROM meal_logs WHERE user_id = ? AND logged_at >= ? ORDER BY logged_at DESC LIMIT ?",
                    (user_id, since_iso, limit),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM meal_logs WHERE user_id = ? ORDER BY logged_at DESC LIMIT ?",
                    (user_id, limit),
                ).fetchall()
            return [self._decode_row(r, ["items"], ["user_confirmed"]) for r in rows if r]  # type: ignore[misc]

    # --- Workout Plans ---
    def list_workout_plans(self, user_id: str) -> List[Dict[str, Any]]:
        if self._supabase is not None:
            res = self._supabase.table("workout_plans").select("*").eq("user_id", user_id).order("created_at", desc=True).execute()
            return res.data or []
        with self._connect() as conn:
            rows = conn.execute("SELECT * FROM workout_plans WHERE user_id = ? ORDER BY created_at DESC", (user_id,)).fetchall()
            return [self._decode_row(r, ["days"], ["is_active"]) for r in rows if r]  # type: ignore[misc]

    def upsert_workout_plan(self, user_id: str, plan_data: Dict[str, Any], plan_id: Optional[str] = None) -> Dict[str, Any]:
        self.ensure_profile(user_id)
        now = now_utc_iso()
        is_active = bool(plan_data.get("is_active", True))
        pid = plan_id or str(uuid.uuid4())
        if self._supabase is not None:
            # Service-role key bypasses RLS, so refuse to upsert over another user's plan id.
            owner = self._supabase.table("workout_plans").select("user_id").eq("id", pid).execute()
            if owner.data and owner.data[0].get("user_id") != user_id:
                pid = str(uuid.uuid4())
            if is_active:
                self._supabase.table("workout_plans").update({"is_active": False}).eq("user_id", user_id).execute()
            row = {
                "id": pid,
                "user_id": user_id,
                "name": plan_data["name"],
                "is_active": is_active,
                "days": plan_data["days"],
            }
            res = self._supabase.table("workout_plans").upsert(row).execute()
            return res.data[0]
        with self._connect() as conn:
            if is_active:
                conn.execute("UPDATE workout_plans SET is_active = 0 WHERE user_id = ?", (user_id,))
            existing = conn.execute("SELECT user_id FROM workout_plans WHERE id = ?", (pid,)).fetchone()
            if existing and existing["user_id"] != user_id:
                pid, existing = str(uuid.uuid4()), None
            if existing:
                conn.execute(
                    "UPDATE workout_plans SET name = ?, is_active = ?, days = ?, updated_at = ? WHERE id = ? AND user_id = ?",
                    (plan_data["name"], 1 if is_active else 0, json.dumps(plan_data["days"]), now, pid, user_id),
                )
            else:
                conn.execute(
                    "INSERT INTO workout_plans (id, user_id, name, is_active, days, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                    (pid, user_id, plan_data["name"], 1 if is_active else 0, json.dumps(plan_data["days"]), now, now),
                )
            saved = conn.execute("SELECT * FROM workout_plans WHERE id = ?", (pid,)).fetchone()
            return self._decode_row(saved, ["days"], ["is_active"])  # type: ignore[return-value]

    # --- Workout Logs ---
    def create_workout_log(self, user_id: str, payload: Dict[str, Any]) -> Dict[str, Any]:
        self.ensure_profile(user_id)
        row_id = str(uuid.uuid4())
        now = now_utc_iso()
        row = {
            "id": row_id,
            "user_id": user_id,
            "plan_id": payload.get("plan_id"),
            "day_key": payload.get("day_key", "adhoc"),
            "logged_at": payload.get("logged_at") or now,
            "machine_id": payload["machine_id"],
            "exercise_name": payload["exercise_name"],
            "input_unit": payload.get("input_unit", "kg"),
            "load_mode": payload.get("load_mode", "total_added"),
            "include_start_weight": bool(payload.get("include_start_weight", True)),
            "sets": payload.get("sets", []),
            "total_working_sets": int(payload.get("total_working_sets", 0)),
            "total_volume_kg": float(payload.get("total_volume_kg", 0)),
            "best_set_weight_kg": float(payload.get("best_set_weight_kg", 0)),
            "estimated_1rm_kg": float(payload.get("estimated_1rm_kg", 0)),
            "duration_mins": int(payload.get("duration_mins", 0)),
            "cardio_metrics": payload.get("cardio_metrics"),
            "notes": payload.get("notes", ""),
            "source": payload.get("source", "manual"),
        }
        if self._supabase is not None:
            res = self._supabase.table("workout_logs").insert(row).execute()
            return res.data[0]
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO workout_logs (
                    id, user_id, plan_id, day_key, logged_at, machine_id, exercise_name,
                    input_unit, load_mode, include_start_weight, sets, total_working_sets,
                    total_volume_kg, best_set_weight_kg, estimated_1rm_kg, duration_mins,
                    cardio_metrics, notes, source, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    row["id"],
                    user_id,
                    row["plan_id"],
                    row["day_key"],
                    row["logged_at"],
                    row["machine_id"],
                    row["exercise_name"],
                    row["input_unit"],
                    row["load_mode"],
                    1 if row["include_start_weight"] else 0,
                    json.dumps(row["sets"]),
                    row["total_working_sets"],
                    row["total_volume_kg"],
                    row["best_set_weight_kg"],
                    row["estimated_1rm_kg"],
                    row["duration_mins"],
                    json.dumps(row["cardio_metrics"]) if row["cardio_metrics"] is not None else None,
                    row["notes"],
                    row["source"],
                    now,
                ),
            )
            saved = conn.execute("SELECT * FROM workout_logs WHERE id = ?", (row_id,)).fetchone()
            return self._decode_row(saved, ["sets", "cardio_metrics"], ["include_start_weight"])  # type: ignore[return-value]

    def list_workout_logs(
        self,
        user_id: str,
        machine_id: Optional[str] = None,
        since_iso: Optional[str] = None,
        limit: int = 100,
    ) -> List[Dict[str, Any]]:
        if self._supabase is not None:
            q = self._supabase.table("workout_logs").select("*").eq("user_id", user_id)
            if machine_id:
                q = q.eq("machine_id", machine_id)
            if since_iso:
                q = q.gte("logged_at", since_iso)
            return q.order("logged_at", desc=True).limit(limit).execute().data or []
        clauses = ["user_id = ?"]
        vals: List[Any] = [user_id]
        if machine_id:
            clauses.append("machine_id = ?")
            vals.append(machine_id)
        if since_iso:
            clauses.append("logged_at >= ?")
            vals.append(since_iso)
        vals.append(limit)
        with self._connect() as conn:
            rows = conn.execute(
                f"SELECT * FROM workout_logs WHERE {' AND '.join(clauses)} ORDER BY logged_at DESC LIMIT ?",
                vals,
            ).fetchall()
            return [self._decode_row(r, ["sets", "cardio_metrics"], ["include_start_weight"]) for r in rows if r]  # type: ignore[misc]

    # --- Daily Metrics ---
    def upsert_daily_metrics(self, user_id: str, metric_date: str, updates: Dict[str, Any]) -> Dict[str, Any]:
        self.ensure_profile(user_id)
        existing = self.get_daily_metric(user_id, metric_date)
        now = now_utc_iso()
        merged = {
            "id": existing["id"] if existing else str(uuid.uuid4()),
            "user_id": user_id,
            "metric_date": metric_date,
            "morning_weight_kg": updates.get("morning_weight_kg", existing.get("morning_weight_kg") if existing else None),
            "water_liters": float(updates.get("water_liters", existing.get("water_liters", 0) if existing else 0)),
            "steps": int(updates.get("steps", existing.get("steps", 0) if existing else 0)),
            "sleep_hours": updates.get("sleep_hours", existing.get("sleep_hours") if existing else None),
            "resting_hr": updates.get("resting_hr", existing.get("resting_hr") if existing else None),
            "active_calories": int(updates.get("active_calories", existing.get("active_calories", 0) if existing else 0)),
            "creatine_taken": bool(updates.get("creatine_taken", existing.get("creatine_taken", False) if existing else False)),
            "fitbit_synced_at": updates.get("fitbit_synced_at", existing.get("fitbit_synced_at") if existing else None),
        }
        if self._supabase is not None:
            res = self._supabase.table("daily_metrics").upsert(merged, on_conflict="user_id,metric_date").execute()
            return res.data[0]
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO daily_metrics (
                    id, user_id, metric_date, morning_weight_kg, water_liters, steps,
                    sleep_hours, resting_hr, active_calories, creatine_taken, fitbit_synced_at, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(user_id, metric_date) DO UPDATE SET
                    morning_weight_kg = excluded.morning_weight_kg,
                    water_liters = excluded.water_liters,
                    steps = excluded.steps,
                    sleep_hours = excluded.sleep_hours,
                    resting_hr = excluded.resting_hr,
                    active_calories = excluded.active_calories,
                    creatine_taken = excluded.creatine_taken,
                    fitbit_synced_at = excluded.fitbit_synced_at
                """,
                (
                    merged["id"],
                    user_id,
                    metric_date,
                    merged["morning_weight_kg"],
                    merged["water_liters"],
                    merged["steps"],
                    merged["sleep_hours"],
                    merged["resting_hr"],
                    merged["active_calories"],
                    1 if merged["creatine_taken"] else 0,
                    merged["fitbit_synced_at"],
                    now,
                ),
            )
        return self.get_daily_metric(user_id, metric_date)  # type: ignore[return-value]

    def get_daily_metric(self, user_id: str, metric_date: str) -> Optional[Dict[str, Any]]:
        if self._supabase is not None:
            res = (
                self._supabase.table("daily_metrics")
                .select("*")
                .eq("user_id", user_id)
                .eq("metric_date", metric_date)
                .execute()
            )
            return res.data[0] if res.data else None
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM daily_metrics WHERE user_id = ? AND metric_date = ?",
                (user_id, metric_date),
            ).fetchone()
            return self._decode_row(row, [], ["creatine_taken"])

    def list_daily_metrics(self, user_id: str, limit: int = 30) -> List[Dict[str, Any]]:
        if self._supabase is not None:
            res = (
                self._supabase.table("daily_metrics")
                .select("*")
                .eq("user_id", user_id)
                .order("metric_date", desc=True)
                .limit(limit)
                .execute()
            )
            return res.data or []
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM daily_metrics WHERE user_id = ? ORDER BY metric_date DESC LIMIT ?",
                (user_id, limit),
            ).fetchall()
            return [self._decode_row(r, [], ["creatine_taken"]) for r in rows if r]  # type: ignore[misc]

    # --- BCI Scans ---
    def create_bci_scan(self, user_id: str, payload: Dict[str, Any]) -> Dict[str, Any]:
        self.ensure_profile(user_id)
        row_id = str(uuid.uuid4())
        now = now_utc_iso()
        row = {
            "id": row_id,
            "user_id": user_id,
            "scan_date": payload["scan_date"],
            "machine_model": payload.get("machine_model", "ACCUNIQ BC380"),
            "scanned_height_cm": payload.get("scanned_height_cm"),
            "weight_kg": payload["weight_kg"],
            "smm_kg": payload["smm_kg"],
            "body_fat_mass_kg": payload["body_fat_mass_kg"],
            "pbf_percent": payload["pbf_percent"],
            "fat_free_mass_kg": payload.get("fat_free_mass_kg"),
            "total_body_water_l": payload.get("total_body_water_l"),
            "protein_kg": payload.get("protein_kg"),
            "minerals_kg": payload.get("minerals_kg"),
            "visceral_fat_level": payload.get("visceral_fat_level"),
            "visceral_fat_area_cm2": payload.get("visceral_fat_area_cm2"),
            "visceral_fat_mass_kg": payload.get("visceral_fat_mass_kg"),
            "abdominal_circ_cm": payload.get("abdominal_circ_cm"),
            "whr": payload.get("whr"),
            "ecw_ratio": payload.get("ecw_ratio"),
            "scan_bmi": payload.get("scan_bmi"),
            "adjusted_bmi": payload.get("adjusted_bmi"),
            "scan_bmr": payload.get("scan_bmr"),
            "adjusted_bmr": payload.get("adjusted_bmr"),
            "total_score": payload.get("total_score"),
            "bio_age": payload.get("bio_age"),
            "segmental_data": payload.get("segmental_data", {}),
            "image_url": payload.get("image_url"),
        }
        if self._supabase is not None:
            res = self._supabase.table("bci_scans").insert(row).execute()
            return res.data[0]
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO bci_scans (
                    id, user_id, scan_date, machine_model, scanned_height_cm, weight_kg, smm_kg,
                    body_fat_mass_kg, pbf_percent, fat_free_mass_kg, total_body_water_l,
                    protein_kg, minerals_kg, visceral_fat_level, visceral_fat_area_cm2,
                    visceral_fat_mass_kg, abdominal_circ_cm, whr, ecw_ratio, scan_bmi,
                    adjusted_bmi, scan_bmr, adjusted_bmr, total_score, bio_age,
                    segmental_data, image_url, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    row["id"],
                    user_id,
                    row["scan_date"],
                    row["machine_model"],
                    row["scanned_height_cm"],
                    row["weight_kg"],
                    row["smm_kg"],
                    row["body_fat_mass_kg"],
                    row["pbf_percent"],
                    row["fat_free_mass_kg"],
                    row["total_body_water_l"],
                    row["protein_kg"],
                    row["minerals_kg"],
                    row["visceral_fat_level"],
                    row["visceral_fat_area_cm2"],
                    row["visceral_fat_mass_kg"],
                    row["abdominal_circ_cm"],
                    row["whr"],
                    row["ecw_ratio"],
                    row["scan_bmi"],
                    row["adjusted_bmi"],
                    row["scan_bmr"],
                    row["adjusted_bmr"],
                    row["total_score"],
                    row["bio_age"],
                    json.dumps(row["segmental_data"]),
                    row["image_url"],
                    now,
                ),
            )
            saved = conn.execute("SELECT * FROM bci_scans WHERE id = ?", (row_id,)).fetchone()
            return self._decode_row(saved, ["segmental_data"])  # type: ignore[return-value]

    def list_bci_scans(self, user_id: str, limit: int = 20) -> List[Dict[str, Any]]:
        if self._supabase is not None:
            res = (
                self._supabase.table("bci_scans")
                .select("*")
                .eq("user_id", user_id)
                .order("scan_date", desc=True)
                .limit(limit)
                .execute()
            )
            return res.data or []
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM bci_scans WHERE user_id = ? ORDER BY scan_date DESC, created_at DESC LIMIT ?",
                (user_id, limit),
            ).fetchall()
            return [self._decode_row(r, ["segmental_data"]) for r in rows if r]  # type: ignore[misc]

    # --- Fitbit Tokens ---
    def save_fitbit_tokens(self, user_id: str, token_data: Dict[str, Any]) -> Dict[str, Any]:
        self.ensure_profile(user_id)
        now = now_utc_iso()
        row = {
            "user_id": user_id,
            "fitbit_user_id": token_data["fitbit_user_id"],
            "access_token": token_data["access_token"],
            "refresh_token": token_data["refresh_token"],
            "expires_at": token_data["expires_at"],
        }
        if self._supabase is not None:
            res = self._supabase.table("fitbit_tokens").upsert(row).execute()
            return res.data[0]
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO fitbit_tokens (user_id, fitbit_user_id, access_token, refresh_token, expires_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(user_id) DO UPDATE SET
                    fitbit_user_id = excluded.fitbit_user_id,
                    access_token = excluded.access_token,
                    refresh_token = excluded.refresh_token,
                    expires_at = excluded.expires_at,
                    updated_at = excluded.updated_at
                """,
                (user_id, row["fitbit_user_id"], row["access_token"], row["refresh_token"], row["expires_at"], now),
            )
        return self.get_fitbit_tokens(user_id)  # type: ignore[return-value]

    def get_fitbit_tokens(self, user_id: str) -> Optional[Dict[str, Any]]:
        if self._supabase is not None:
            res = self._supabase.table("fitbit_tokens").select("*").eq("user_id", user_id).execute()
            return res.data[0] if res.data else None
        with self._connect() as conn:
            row = conn.execute("SELECT * FROM fitbit_tokens WHERE user_id = ?", (user_id,)).fetchone()
            return dict(row) if row else None


_repo_instance: Optional[NutrivaRepository] = None


def get_repo() -> NutrivaRepository:
    """FastAPI dependency returning singleton repository."""
    global _repo_instance
    if _repo_instance is None:
        _repo_instance = NutrivaRepository(get_settings())
    return _repo_instance


def reset_repo_for_tests(sqlite_path: str) -> NutrivaRepository:
    """Reset singleton repository for isolated pytest runs."""
    global _repo_instance
    _repo_instance = NutrivaRepository(get_settings(), sqlite_path=sqlite_path)
    return _repo_instance

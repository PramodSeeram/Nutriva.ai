# Nutriva.ai

Full-stack TypeScript (Next.js 15+ PWA) + Python 3.12 (FastAPI) AI Health, Nutrition & Strength Coach built for a private family circle.

## Key Capabilities
- **Dual UI Modes**: Pro / Gym Mode (`lbs`/`kg` set logger, 1RM & volume charts, macro targets, ACCUNIQ BC380 scanner) and Simple / Parents Mode (high-contrast, Telugu-first voice-in / voice-out wellness interface).
- **Deterministic Clinical Nutrition & Guardrails**: Zero-LLM math for BMR/TDEE/macros, verified height override (`177.8 cm`), clinical floors, and guardrails for `kidney_issue`, `diabetes`, `high_bp`, `thyroid`, and `joint_pain`.
- **Mixed `lbs`/`kg` Gym Equipment Engine**: Pre-loaded Hammer Strength, Life Fitness, Precor, and Panatta machines with dual-value storage (`KG_PER_LB = 0.45359237`), Epley 1RM, PR detection, and unit-aware progressive overload with Fitbit sleep recovery overrides.
- **Meal Photo + 2-Second Oil Confirmation**: Client-side JPEG compression (`<= 1024px`), Indian/Hyderabadi NIN/IFCT food database, and 1-tap oil & portion confirmation.
- **Bilingual Voice & ACCUNIQ BC380**: Azure AI Speech (`te-IN` + `en-IN`) + Azure OpenAI `gpt-4o` OCR with deterministic height-discrepancy checks.
- **Fitbit Sync, 3-Layer Habit Memory & Adaptive TDEE**: PKCE OAuth2 sync, nightly habit summaries, deterministic 14-day adaptive TDEE recalculation, and Web Push nudges.

## Local Development

### 1. Backend (Python 3.12 + FastAPI)
```bash
cd backend
uv venv --python python3.12 .venv
uv pip install --python .venv/bin/python -r requirements.txt
.venv/bin/pytest -v
.venv/bin/uvicorn app.main:app --reload --port 8000
```

### 2. Frontend (Next.js 15+ PWA)
```bash
cd frontend
npm install
npm run dev
```

### 3. Database
Apply `supabase/schema.sql` in your Supabase SQL Editor (`ap-south-1`), or run locally out-of-the-box using the built-in SQLite persistence layer when `SUPABASE_URL` is blank.

# Nutriva.ai Project Specification

Nutriva.ai is a private family & lifter AI health, strength, and clinical nutrition coach built with Next.js 15+ (App Router, TypeScript, Tailwind CSS, PWA) and Python 3.12+ FastAPI, backed by Supabase PostgreSQL (Mumbai `ap-south-1`), Azure OpenAI (`gpt-4o-mini` + `gpt-4o`), Azure AI Speech (`te-IN` / `en-IN`), and Fitbit OAuth2 PKCE.

## User Modes
1. **Primary Lifter & Gym Friends (Pro Mode)**:
   - Exact `lbs` / `kg` mixed-equipment gym logging (`KG_PER_LB = 0.45359237`) across Hammer Strength, Life Fitness, Precor, Panatta, and custom exercises.
   - Deterministic nutrition targets with verified height override (`177.8 cm` / `5'10"`), macro & oil confirmation sheet, ACCUNIQ BC380 OCR comparison, progressive overload + sleep recovery override, and adaptive TDEE.
2. **Parents / Older Family Members (Simple Mode)**:
   - High-contrast warm daylight UI (`[data-ui-mode="simple"]`), Telugu-first (`te-IN`) voice-in / voice-out coaching, 2-button hero dashboard (`Snap Meal Photo` + `Hold to Speak`), and clinical safety guardrails (`diabetes`, `high_bp`, `thyroid`, `kidney_issue`, `joint_pain`).

## Security & Architecture Invariants
- Zero secrets in frontend or git-tracked files.
- Every endpoint (except `/health` and `/api/auth/verify-invite`) verifies `Authorization: Bearer <jwt>` and scopes queries to `user_id`.
- Scheduled cron endpoints require `X-Cron-Secret`.
- LLMs never perform BMR, BMI, TDEE, macro sums, oil math, `lbs/kg` conversions, or 1RM calculations; all math is deterministic Python.
- Universal medication safety rule is injected into all AI prompts: Nutriva.ai coaches food, habits, and movement only—never start, stop, or alter prescribed medications.

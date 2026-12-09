# Design Stack Workflow

Follow these installed skills in order whenever designing, building, auditing, or polishing UI in this workspace:

1. **Brand Blueprint (`design-md`)**: Read or establish `DESIGN.md` tokens first before writing UI styles. Use `references/brands/` as inspiration for hierarchy, density, restraint, and rhythm.
2. **Palette, Fonts & System Generation (`ui-ux-pro-max`)**: Query `scripts/search.py` (`--design-system`, `--domain`, `--stack`) for grounded color palettes, typography pairings, and UX rules instead of guessing.
3. **Layout, Spacing & Visual Browser Gate (`design-taste-frontend`)**: Follow `tasteskill` layout rhythm, equal content edges, and run visual/spacing checks (`consistency.mjs` / `gate.mjs`).
4. **Motion & Micro-interactions (`emil-design-eng`, `animate`, `choreograph`, `animate-expo`, `animation-performance`, `find-animation-opportunities`, `fix-layout-shift`)**: Build purposeful, interruptible, composite-only (`transform`/`opacity`) animations with proper easing (`ease-out` entrances, sub-300ms UI transitions, `prefers-reduced-motion`).
5. **Redlining, Slop Cleanup & Token Auditing (`unslop`, `web-design-guidelines`, `review-animations`, `improve-animations`)**: Strip AI-slop clichés, audit spacing & CSS token compliance against `DESIGN.md` and Web Interface Guidelines, and review motion diffs before shipping.

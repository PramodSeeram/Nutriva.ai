# Nutriva.ai Design Language

## Principles
- **Two modes, one truth**: Pro Mode (`data-ui-mode="pro"`) fuses Dribbble `25308612` OLED Bento Fitness Widgets (high-contrast squircle cards, white dot-matrix step card, pastel pink weekly matrix, electric lime streak dots) with Dribbble `27785852` VoltFit dark health-tech inner-rim glassmorphism (`#070803` void canvas, `#CFFF00` electric volt accent, split liquid-glass bottom dock). Simple Parents Mode (`data-ui-mode="simple"`) uses calm warm daylight paper (`#FAF7F2` canvas, `18px+` base text, `64px+` touch buttons) with Telugu-first voice coaching.
- **No AI-slop chrome**: Zero purple/blue neon gradients, zero gradient text, zero blurry external neon blobs, zero emojis as UI icons (`lucide-react` at 1.5–1.75 stroke only), and zero hype copy.
- **Numbers stay aligned**: Every calorie, macro, set weight (`lbs` / `kg`), 1RM, step count, and timer uses `font-variant-numeric: tabular-nums` so columns never jitter.
- **4px spacing rhythm**: All spacing, padding, gaps, and radii come from the defined scale (`4, 8, 12, 16, 20, 24, 32, 48, 64px`).

## Color

### Pro / Gym Bento + VoltFit Mode (`[data-ui-mode="pro"]` — default)
| Token | Hex / Value | Role |
| :--- | :--- | :--- |
| `--bg-canvas` | `#070803` | Void Obsidian OLED app canvas |
| `--bg-surface` | `#0E1114` | Primary dark bento widget surface (`20px–26px` radius) |
| `--bg-elevated` | `#181C22` | Elevated pills, input wells, secondary circles (`#262626`) |
| `--border-subtle` | `rgba(255, 255, 255, 0.10)` | Crisp hairline card & dock borders |
| `--text-primary` | `#F8FAFC` | Primary headings & hero metrics |
| `--text-secondary` | `#CBD5E1` | Body text & secondary values |
| `--text-muted` | `#8492A6` | Axis labels, ghost previous sets, captions |
| `--accent-primary` | `#C8F904` | Volt Lime primary CTA, active rings, streak dots (`#CFFF00` highlight) |
| `--on-accent-primary` | `#070803` | Deep obsidian ink on Volt buttons (AAA contrast) |
| `--accent-coral` | `#FB7185` | Coral Pink / Rose `#EC84AE` HR, sleep, strain & burn widget accent |
| `--accent-crimson` | `#F74548` | ECG heart-rate waveform & zone badge |
| `--accent-success` | `#22C55E` | Emerald protein progress, PR badges, goals hit |
| `--accent-warning` | `#F59E0B` | Oil confirmation & recovery alerts |
| `--accent-danger` | `#EF4444` | Clinical guardrail alerts, destructive actions |
| `--accent-voice` | `#38BDF8` | Sky hydration & voice input accent |
| `--bento-white-bg` | `#FFFFFF` | High-contrast Total Steps + Streak contrast card |
| `--bento-white-ink` | `#090909` | Ink on white bento card (`#7A7A7A` micro-labels) |
| `--bento-pink-bg` | `#FFC2DB` | Pastel Pink Weekly Activity Dot-Matrix card (`#090909` filled / `#FFFFFF` empty dots) |
| `--rim-olive` | `rgba(150, 174, 69, 0.22)` | Subtle semantic inner-rim glow for Schedule & Rest Timer |
| `--rim-crimson` | `rgba(122, 31, 33, 0.36)` | Subtle semantic inner-rim glow for Heart Rate / Strain |
| `--rim-amber` | `rgba(144, 109, 0, 0.26)` | Subtle semantic inner-rim glow for Calories & Steps |

### Simple / Parents Mode (`[data-ui-mode="simple"]`)
| Token | Hex / Value | Role |
| :--- | :--- | :--- |
| `--bg-canvas` | `#FAF7F2` | Warm daylight paper background |
| `--bg-surface` | `#FFFFFF` | High-contrast cards |
| `--bg-elevated` | `#F2EDE4` | Soft nested panels |
| `--border-subtle` | `#DFD9CE` | Clean warm borders |
| `--text-primary` | `#141413` | Ultra-high contrast ink (>15:1 AAA) |
| `--text-secondary` | `#3D3B37` | Subtitles & Telugu guidance |
| `--text-muted` | `#6B675E` | Supporting captions |
| `--accent-primary` | `#15803D` | Calm clinical green primary action (`#FFFFFF` text) |
| `--on-accent-primary` | `#FFFFFF` | White ink on primary green |
| `--accent-coral` | `#E11D48` | Heart rate / active burn accent |
| `--accent-voice` | `#1D4ED8` | Voice action button (`#FFFFFF` text) |
| `--accent-success` | `#15803D` | Daily habit rings complete |
| `--accent-warning` | `#B45309` | Gentle dietary / sodium / sugar tip |
| `--accent-danger` | `#B91C1C` | Medical alert banner |

## Typography
- **Dot-Matrix Numerals**: `DotGothic16` (400) for crisp Bento step counters, streak totals, and rest countdowns (`tabular-nums`).
- **Display / Metrics (Pro)**: `Barlow Condensed` (500, 600) for hero calorie/1RM/bento figures.
- **UI Body**: `Plus Jakarta Sans` (400, 500, 600) for crisp mobile readability.
- **Numeric / Set Inputs**: `JetBrains Mono` (400, 500) + `font-variant-numeric: tabular-nums`.
- **Telugu Script**: `Noto Sans Telugu` (400, 500, 600) loaded across all modes.
- **Scale**: `12px` caption/table meta, `14px` UI body, `16px` mobile inputs (`>= 16px` prevents iOS zoom), `18px` Simple Mode base, `24px–44px` section & hero bento metrics.

## Spacing
- Base unit: `4px`
- Allowed scale: `4, 8, 12, 16, 20, 24, 32, 48, 64`
- Mobile-first shell: `max-w-md` (`448px`) on mobile with `14px` bento grid gaps and `env(safe-area-inset-bottom)` dock clearance, expanding cleanly to 2–3 bento columns on `md`/`lg` viewports.

## Radius & Elevation
- `--radius-sm: 8px` (chips, inputs, table rows)
- `--radius-md: 12px` (inner sub-cards, buttons)
- `--radius-lg: 22px` (bento widget cards, bottom sheets, hero panels; `26px` squircle on contrast cards)
- `--radius-full: 9999px` (toggle pills, rings, split liquid-glass dock, AI coach FAB)
- Pro Mode depth uses surface steps, `1px` hairlines (`--border-subtle`), and subtle semantic `inset 0 0 32px` inner-rim vignettes; Simple Mode adds soft neutral `0 2px 10px rgba(20, 20, 19, 0.06)`.

## Motion
- `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`
- `--ease-in-out: cubic-bezier(0.77, 0, 0.175, 1)`
- `--ease-drawer: cubic-bezier(0.32, 0.72, 0, 1)`
- Button press `:active`: `transform: scale(0.97)` over `120ms var(--ease-out)`.
- `UnitTogglePill` (`lbs | kg`): `140ms var(--ease-out)` transform pill indicator; never animate width/height.
- `OilConfirmSheet`: `260ms var(--ease-drawer)` vertical sheet entrance.
- Honor `@media (prefers-reduced-motion: reduce)` everywhere.

## Components
- **Button**: Min `44px` height in Pro Mode (`64px` hero actions in Simple Mode), `12px` radius, crisp `:active` scale.
- **Split Liquid-Glass Floating Dock**: `rgba(255,255,255,0.09)` + `backdrop-blur(18px)` navigation dock paired with detached `#C8F904` AI Coach circular FAB.
- **Bento Widgets**: White contrast Steps + Dot-Matrix card, Pastel Pink `#FFC2DB` 7-day completion matrix, Rose-Pink `#EC84AE` Calorie/HR widget with `#BFF974` threshold line, 48-tick linear ruler bar, and Olive-rim Workout Launch card.
- **Oil Confirmation Sheet**: 1-tap oil pills (`None 0 tsp | Low 0.5 tsp | Medium 1.5 tsp | High 3 tsp`) + portion multipliers (`0.5x | 1x | 1.5x`).

## Do / Don't
- **Do** use sentence case (`Calories remaining`), `lucide-react` icons, and exact `tabular-nums`.
- **Don't** render emojis as UI icons, purple/blue gradient cards, glowing exterior drop shadows, or raw unconfirmed AI nutrition guesses.

## References
- Dribbble `25308612` (Fitness App Widgets) & Dribbble `27785852` (VoltFit dark health-tech animations)
- `references/brands/oura` (warm daylight Simple Mode calm hierarchy)
- `emil-design-eng` motion curves, `fix-layout-shift` reserved dimensions & `tabular-nums`, `unslop` 9-pass redline standards

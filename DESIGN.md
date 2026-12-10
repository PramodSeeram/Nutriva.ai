# Nutriva.ai Design Language

## Principles
- **Two modes, one truth**: Pro Mode (`data-ui-mode="pro"`) follows Dribbble `25308612` Fitness App Widgets: near-black page, pure-black flat squircle cards, pink as the one accent, a white Steps + Streak card, a pastel pink weekly matrix, pink heart-rate bars, soft-lime streak dots, and dot-matrix numerals for every metric. Dribbble `27785852` VoltFit supplies two dashboard components that keep their own look inside this theme: the glowing lime Weekly Schedule calendar and the slate Recommended Session card with the anatomy figure. Simple Parents Mode (`data-ui-mode="simple"`) uses calm warm daylight paper (`#FAF7F2` canvas, `18px+` base text, `64px+` touch buttons) with Telugu-first voice coaching.
- **No AI-slop chrome**: Zero purple/blue neon gradients, zero gradient text, zero blurry external neon blobs, zero emojis as UI icons (`lucide-react` at 1.5–1.75 stroke only), and zero hype copy.
- **Numbers stay aligned**: Every calorie, macro, set weight (`lbs` / `kg`), 1RM, step count, and timer uses `font-variant-numeric: tabular-nums` so columns never jitter.
- **4px spacing rhythm**: All spacing, padding, gaps, and radii come from the defined scale (`4, 8, 12, 16, 20, 24, 32, 48, 64px`).

## Color

### Pro / Widgets Mode (`[data-ui-mode="pro"]` — default)
| Token | Hex / Value | Role |
| :--- | :--- | :--- |
| `--bg-canvas` | `#19181B` | Near-black page behind the widgets (black + pink theme) |
| `--bg-surface` | `#000000` | Pure-black flat widget cards (`28px` radius, no glow) |
| `--bg-elevated` | `#1C1C1F` | Icon circles, input wells, secondary pills |
| `--border-subtle` | `rgba(255, 255, 255, 0.07)` | Near-invisible card hairline |
| `--text-primary` | `#FFFFFF` | Headings & dot-matrix metrics |
| `--text-secondary` | `#D4D4D8` | Body text |
| `--text-muted` | `#8E8E93` | Micro-labels (Avg, Range, Streak), axis labels |
| `--accent-primary` | `#F28AB8` | Pink: primary CTAs, coach FAB, water steppers, progress fills |
| `--on-accent-primary` | `#0A0A0A` | Ink on pink |
| `--accent-lime` | `#C9F27B` | Lime only for gym-streak dots, the START pill and the HR average line |
| `--accent-pink` / `--accent-coral` | `#EC84AE` | Heart-rate bars & heart icon, strain |
| `--accent-success` | `#C9F27B` | Goals hit, PR badges (same as `--accent-lime`) |
| `--accent-warning` | `#F5B94A` | Oil confirmation & recovery alerts |
| `--accent-danger` | `#FF5F57` | Clinical guardrail alerts, destructive actions |
| `--accent-voice` | `#8FD3FF` | Hydration & voice input |
| `--bento-white-bg` / `--bento-white-ink` | `#FFFFFF` / `#0A0A0A` | Total Steps + Streak contrast card |
| `--bento-pink-bg` | `#F8C3DC` | Weekly dot-matrix card (`#0A0A0A` filled / `#FFFFFF` empty dots) |
| `--rim-*` | `transparent` | Retired generic inner glows (kept as tokens so old classes render flat) |
| `--volt-lime` | `#C8F904` | VoltFit exception only: Weekly Schedule glow, W-counter, today dot, session pill dot |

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
- **Dot-Matrix Numerals**: `Doto` variable (OFL, self-hosted via `next/font/local`, weight 800) for every dashboard metric, in the style of Nothing's Ndot (which isn't licensed for reuse). Metrics count up on change via `DotNumber`.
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
- `--radius-lg: 28px` (widget cards, bottom sheets, hero panels; `26px` squircle on contrast cards)
- `--radius-full: 9999px` (toggle pills, rings, split liquid-glass dock, AI coach FAB)
- Pro Mode depth is flat: black cards on charcoal, `1px` near-invisible hairlines, no glows or gradients; Simple Mode adds soft neutral `0 2px 10px rgba(20, 20, 19, 0.06)`.

## Motion
- `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`
- `--ease-in-out: cubic-bezier(0.77, 0, 0.175, 1)`
- `--ease-drawer: cubic-bezier(0.32, 0.72, 0, 1)`
- Button press `:active`: `transform: scale(0.97)` over `120ms var(--ease-out)`.
- `UnitTogglePill` (`lbs | kg`): `140ms var(--ease-out)` transform pill indicator; never animate width/height.
- `OilConfirmSheet`: `260ms var(--ease-drawer)` vertical sheet entrance.
- Honor `@media (prefers-reduced-motion: reduce)` everywhere.

## Widget motion

- `.widget-in`: each dashboard card rises 14px and fades in (420ms ease-out), staggered 60ms by its `--i` order.
- `.dot-in`: matrix and streak dots scale from 0, staggered 14ms by `--d`.
- `.bar-grow`: heart-rate bars grow from the baseline (`scaleY`), staggered 50ms.
- All three are transform/opacity only and switch off under `prefers-reduced-motion`.

## Components
- **VoltFit Weekly Schedule** (`.schedule-card`): olive-to-lime radial fill with `inset 0 0 36px` lime glow, dark glass day chips, lighter Today chip, glowing `--volt-lime` dot.
- **VoltFit Recommended Session** (`.session-card`): slate `#3A414B → #0C0F13` gradient, anatomy figure whose worked muscles pulse (`opacity` 0.55→1, 1.6s, off under reduced motion).
- **Button**: Min `44px` height in Pro Mode (`64px` hero actions in Simple Mode), `12px` radius, crisp `:active` scale.
- **Split Liquid-Glass Floating Dock**: `rgba(255,255,255,0.09)` + `backdrop-blur(18px)` navigation dock paired with detached `--accent-primary` pink AI Coach circular FAB.
- **Bento Widgets**: White contrast Steps + Dot-Matrix card, Pastel Pink `#FFC2DB` 7-day completion matrix, Rose-Pink `#EC84AE` Calorie/HR widget with `#BFF974` threshold line, 48-tick linear ruler bar, and Olive-rim Workout Launch card.
- **Oil Confirmation Sheet**: 1-tap oil pills (`None 0 tsp | Low 0.5 tsp | Medium 1.5 tsp | High 3 tsp`) + portion multipliers (`0.5x | 1x | 1.5x`).

## Do / Don't
- **Do** use sentence case (`Calories remaining`), `lucide-react` icons, and exact `tabular-nums`.
- **Don't** render emojis as UI icons, purple/blue gradient cards, glowing exterior drop shadows, or raw unconfirmed AI nutrition guesses.

## References
- Dribbble `25308612` (Fitness App Widgets) & Dribbble `27785852` (VoltFit dark health-tech animations)
- `references/brands/oura` (warm daylight Simple Mode calm hierarchy)
- `emil-design-eng` motion curves, `fix-layout-shift` reserved dimensions & `tabular-nums`, `unslop` 9-pass redline standards

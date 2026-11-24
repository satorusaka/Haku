# Design handoff · Studio and Display Runtime

**Status:** Handoff for implementation under [ADR-017](../../decisions/ADR-017-production-frontend.md), 24 November 2026. Tracks Linear HAK-23.

The approved designs live in Sketch: the **Haku DS** library and the **Haku Flows** file in the Haku Sketch workspace ([Haku Flows](https://sketch.com/s/3ad934b8-360d-4bf5-86ac-77a68cd41526)). This folder carries what code needs from them. The design direction behind them is [`direction.md`](../direction.md).

The tokens and component names here replace the Design Language v0.1 palette and Admin Studio candidates, which were removed on 24 November 2026.

## Contents

| File | What it is |
| --- | --- |
| [`tokens.json`](tokens.json) | Every token: colour for dark, light and the five display key presets, typography, radius, spacing, shadow, motion. Generated. |
| [`tokens.css`](tokens.css) | The same tokens as CSS variables (`--haku-*`), the shadcn/ui role mapping (`--background`, `--primary`, `--border`, `--ring`…) and a Tailwind v4 `@theme inline` block. Generated. |
| [`component-map.md`](component-map.md) | Haku DS components → shadcn/ui (Base UI) components, with the Haku components that need building. |
| [`screens/`](screens/) | Reference PNGs at 1× of the first flow, the shell, page templates, display states, narrow Studio and the design-system boards. |
| [`source/`](source/) | The Sketch swatch export and the script that generates `tokens.json` and `tokens.css`. |

## Using the tokens

- Copy `tokens.css` into the tokens package, or import it, and keep it generated. Don't hand-edit values.
- Dark is the default. Set `data-theme="light"` on `<html>` (the root element, so the shadcn role variables resolve against the right theme).
- Display key colour: set `data-key="cyan|signal|amber|phosphor|violet"` on the display root. Cyan is the default. Studio never uses key colours for UI; the Studio accent is Jade (`Accent/*`).
- Tailwind v4 utilities come from the `@theme inline` block: `bg-surface-canvas`, `text-text-secondary`, `border-border-default`, `rounded-panel`, `text-studio-body`, plus the shadcn names (`bg-background`, `bg-primary`…).
- Fonts: Geist and Geist Mono. Icons: Hugeicons Stroke Rounded (free set, MIT), 16 and 20 px.
- Radius: badge 4, control 6, panel/card 10, dialog 14, editor bezel 16. Display tiles: 1-row 16, 2-row 20, wells 12, all multiplied by the display theme's corner scale.
- Spacing: 4 px base.
- Motion: direct feedback 120–180 ms ease-out; panels in 200 ms, out 140 ms; display page swipe 280 ms; reduced motion crossfades only. These durations are proposals that haven't been validated.

## Regenerating from Sketch

1. In Sketch, read the swatches of the `Haku Theme · Dark`, `Haku Theme · Light` and `Haku Key · *` libraries into `source/sketch-swatches.json` (name → `#rrggbbaa`). The Sketch MCP `run_code` tool can do this with `library.getDocument().swatches`.
2. Run `python3 docs/design/handoff/source/generate_tokens.py docs/design/handoff docs/design/handoff/source/sketch-swatches.json`.
3. Text styles, radius, shadow and motion are listed in the script. Update them there when the Sketch text styles change.

## Breakpoints and screens

- Studio: 1440 desktop, 768 tablet, 390 phone. The editor needs at least tablet landscape (1024); on a phone it's a read-only preview (N7).
- Display reference in the designs: 800 × 480 CSS px, 10 × 6 grid, cell 68, gap 10, origin (15, 11). The profile contract currently uses one 12 px padding and 8 px gaps; until that open item in the [display system](../../architecture/display-system.md#calibration-and-reference-grid) is decided, code follows the contract. A widget at column c, row r with footprint w × h sits at (15 + 78c, 11 + 78r) and measures (78w − 10) × (78h − 10).
- Screen codes in file names match Haku Flows: O onboarding, F fleet and pairing, E editor, R runtime, I integrations, N narrow Studio, Z empty states, K extensions.

## First flow (HAK-84)

Sign in (`o2`) → Displays (`f1`) → New display (`f2`) → Pair display (`f3`) → on the display: confirm pairing (`f7`) and waiting for a publication (`f10`) → Display detail (`f4`) → editor: add widgets (`e1`), bind (`e2`), place (`e3`), review & publish (`e4`), published (`e5`) → display live (`r1`). The editor canvas depends on the separate canvas spike.

## Decisions (project owner, 24 November 2026)

- **Body strong** is Geist Medium (500), 14/20. Updated in Sketch and in the tokens.
- **Motion** durations are provisional. Refine them while building the frontend and feed the final values back into Sketch and `tokens.json`.
- **QR codes:** the implementing agent chooses the generator. It must produce a real, scannable code for the pairing link, render crisply at any size (SVG preferred), and work offline.
- **Glass scrim:** see [`glass-scrim.md`](glass-scrim.md) (proposed; validate on the reference display).
- **Charts (decided):**
  - Studio uses shadcn/ui's Chart component, which wraps Recharts, themed with the tokens. It covers the Overview stat-and-area rows.
  - The shared renderer doesn't use a chart library. The display's dot-matrix bars, step lines, sparklines and dot rings are small, fixed-size SVG primitives in `packages/renderer`, using `d3-shape` and `d3-scale` only if the maths needs them. This keeps shadcn/ui and Recharts out of the renderer and the kiosk bundle small.

## Open questions

1. Long values: labels and titles end in an ellipsis in code (CSS `text-overflow`), which Sketch can only show with pre-truncated strings. See `screens/` and the Display Kit board "Sample · Long values & formats".

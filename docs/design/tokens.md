# Design tokens

**Proposed ·** [Design Language v0.1](README.md)

> **Superseded for implementation.** The palette below is the v0.1 candidate (charcoal and apricot). Production clients use the Sketch-derived tokens in [`handoff/tokens.json`](handoff/tokens.json) and [`handoff/tokens.css`](handoff/tokens.css), per [`direction.md`](direction.md). The role names here are kept for reference.

Define semantic roles shared by Studio and the display. Use density and type roles appropriate to each surface. Component styles should reference roles such as `text.secondary` or `surface.raised`, so palette changes stay in the theme. These names are design roles and future CSS or SDK mappings can use their own structure.

## Dark palette

| Role | Candidate | Use |
| --- | --- | --- |
| `canvas` | `#14171B` | Main background |
| `sidebar` | `#16191D` | Studio navigation |
| `surface.default` | `#1C2025` | Cards, tiles, panels |
| `surface.raised` | `#242930` | Floating panels, menus, hover |
| `surface.active` | `#2D333C` | Pressed or selected neutral surfaces |
| `border.subtle` | `#2A2F37` | Decorative dividers |
| `border.strong` | `#3B424D` | Stronger neutral separators |
| `text.primary` | `#F2F4F7` | Main labels and values |
| `text.secondary` | `#A9B1BD` | Help text and metadata on raised surfaces |
| `text.tertiary` | `#7D8795` | Quiet metadata on the canvas where contrast holds |
| `accent.default` | `#EBA36B` | Warm apricot for primary actions and selected affordances |
| `accent.strong` | `#F5B989` | Hover or emphasis for the accent |
| `accent.on` | `#191B1E` | Content on an accent fill |
| `status.success` | `#43C69A` | Healthy or online |
| `status.warning` | `#EAB869` | Degraded or stale |
| `status.danger` | `#ED7777` | Errors and destructive actions |
| `status.info` | `#7BAFF4` | Informational states |

Treat `focus.ring` and `border.control` as separate roles. Apricot is a candidate for focus on dark neutrals. Choose a stronger treatment on accent fills and any surface where the ring or control boundary is hard to distinguish. The neutral borders above are too low contrast to identify a control by themselves. Use status colors with words or icons. Reserve the warm accent for selection and action emphasis.

Light theme seed values are `#F7F8FA` canvas, `#FFFFFF` surface, `#E1E5EA` divider, `#20242A` primary text, and `#65707D` secondary text. Complete the light status, focus, and accent pairs before using them. Photo-backed layouts need their own contrast treatment.

## Type, icons, and density

| Role | Studio candidate | Display candidate |
| --- | --- | --- |
| Screen title | 22–26 px, semibold | Page chrome is sparse. Hero scale depends on placement and viewing distance. |
| Section title | 15–17 px, semibold | 14–18 px when the section helps navigation or reading |
| Body and rows | 13–14 px, regular or medium | Use the footprint-specific hierarchy in [Display Runtime](display-runtime.md). |
| Help and metadata | 12–13 px | Reserve room for freshness, units, and availability. |
| Icons | 16–20 px for controls and navigation | 18–24 px for tiles and 24–48 px for Full Page imagery, subject to view distance. |

Evaluate Geist Sans and Inter with a system sans and suitable locale fallback. A mono face is useful for URLs, IDs, and technical values. Prefer tabular numerals for clocks and changing values. Evaluate Lucide, Tabler, or Phosphor as a single primary icon family. These choices are open.

## Spacing, surfaces, and motion

| Role | Proposed starting value |
| --- | --- |
| `space.*` | 4, 8, 12, 16, 20, 24, 32, 40, 48 px |
| Studio shell | 220–240 px sidebar, 60–68 px optional rail, 56–60 px header, 24–32 px desktop inset |
| Studio controls | 36–40 px regular, around 32 px compact. Keep the actionable area usable at each density. |
| Corners | Controls 7–9 px, panels 10–12 px, dialogs 14–16 px, display tiles 14–20 px |
| Elevation | Subtle 1 px dividers and surface changes. Reserve shadow for menus, drawers, and dialogs. |
| Motion | 120–180 ms for direct feedback, 180–240 ms for drawers. Reduced motion can switch without movement. |
| Media and charts | Use separate roles for scrims, readable backings, bounded chart series, and semantic chart states. |

Functional text targets [WCAG AA text contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html). Necessary visual cues for controls and graphics target [non-text contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html). Calculated examples from the candidate palette: accent text on apricot is 8.20:1 and secondary text on the raised surface is 6.77:1. Tertiary text on that raised surface is 4.02:1, so use secondary for normal-sized metadata there. Retest actual states, photo overlays, selected fills, and focus indicators. This palette check is not a UI accessibility audit.

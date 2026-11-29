# ADR-031 · Widget SDK and style system

**Status** · Proposed on 29 November 2026 ([HAK-14](https://linear.app/haku-displays/issue/HAK-14)). Once accepted, it supersedes [ADR-007](ADR-007-presentation-runtime.md) and the format parts of [ADR-013](ADR-013-mvp-widget-format-and-identity.md). Open questions: can extension capabilities carry actions from the start, and what are the render budgets ([HAK-106](https://linear.app/haku-displays/issue/HAK-106)).

## Context

Haku wants first-party and third-party widgets that can each look distinct but still feel like one system, as iOS widgets do. Today's package format (version 1) has six node types and no style contract, so custom visualisations such as a GitHub contribution graph can't be built. [ADR-007](ADR-007-presentation-runtime.md) proposes declarative trees drawn by a trusted renderer, but it doesn't cover style or the shape of a widget's data.

## Decision

### One SDK, data not code

First-party and third-party widgets use the same SDK and package format. A package is data, and TypeScript builders compile to it. Studio, the display and validation share one renderer. No widget code runs on the display, and widgets never make network calls. Isolated custom UI is dropped.

### Widgets bind to capabilities

A widget declares typed inputs. Each input names a capability, and any resource that provides that capability can be bound to it.

- **Standard capabilities** are defined by Haku: switch, light, level, button, media playback, calendar events, sensor number, cover position, and others as they are decided. Any integration can provide them, so widgets built on them work across integrations.
- **Extension capabilities** are defined by an extension package, namespaced, with a bounded JSON schema for their reports. Only that extension's adapter provides them. The adapter does the data work, and the widget lays out the result.

### Style system

| Layer | The system owns | The author chooses |
| --- | --- | --- |
| Container | Corner radius, content margins, surface, scrim | A shape: `standard`, or `capsule` on any one-row or one-column footprint (a circle at 1×1, a pill otherwise). A background: the system surface, an author colour or gradient, or an image. The system may replace the background in Glass, Tinted or Low power |
| Colour | Semantic tokens and the key colour | A palette with light and dark values for each colour, contrast-checked at validation; which nodes are accents |
| Type | Font families, and sizes derived from the cell pitch | Role, weight within the role, tabular digits, line limit |
| Layout | Spacing scale and safe area | Stack, grid, overlay, alignment, content priority |
| Icons | Hugeicons by name | Bundled monochrome SVG icons, sanitised and tintable |
| Motion | Page transitions, timing, and the Low power and reduced motion behaviour | A content transition for each node (crossfade, blur swap, slide or number roll). Images crossfade |

Authors never set pixel sizes, font families or CSS.

### Primitives and layouts

- **Primitives:** layout (stack, grid, overlay), content (text, value, icon, image, time, date), data (repeat, grid repeat, conditional, format), drawing (shape, ring, bar, sparkline, chart) and controls (toggle, button, slider, stepper). Templates are prebuilt compositions of these.
- **Expressions** are a fixed set: field lookup, compare, boolean, default, format, scale and clamp. No JavaScript.
- A package declares **one layout per supported footprint**, with optional Ambient and Interactive variants. Studio offers only the declared footprints, so there are no selection or fallback rules.
- **Full Page** widgets declare a full-screen layout with optional complication slots. They are used for Full Page layouts and for the screen saver ([ADR-030](ADR-030-display-settings.md)).
- **Render budgets** per footprint replace open-ended limits. HAK-106 measures them, including a reduced budget for Low power.

## Alternatives

- **Isolated custom UI** (web components or iframes). This gives the most freedom, but it breaks the consistent look, theming and performance guarantees.
- **Widgets tied to integrations.** This is simpler, but every integration would need its own media player.

## Consequences

- This introduces package format version 2. Version 1 packages keep working and render in Full colour.
- The adapter protocol gains extension capability schemas, and the set of standard capabilities grows, starting with media and calendar for Smart rotate.
- Before this is accepted, two reference widgets prove the format: a Media widget that works across integrations and the GitHub contribution graph.

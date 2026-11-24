# Haku design

**Status:** Index of the design documentation, updated 24 November 2026.

Haku should feel like a quiet control room: precise enough for managing infrastructure and calm enough to live on a screen all day. Studio is a flat, dense admin tool for the owner. The display is an instrument in the room, read at a glance and used by touch or keyboard.

The approved designs live in Sketch (the **Haku DS** library and the **Haku Flows** file). These pages describe the direction and carry what code needs from Sketch. The [accepted decision log](../decisions/README.md) stays authoritative over all of them.

## Start here

| Page | Use it for |
| --- | --- |
| [Design direction](direction.md) | The current design: Studio, the display, themes, the Sketch files and the decisions log. |
| [Implementation handoff](handoff/README.md) | Generated tokens (CSS, shadcn/ui roles, Tailwind), the Haku DS → shadcn/ui component map, Glass scrim rules and reference screens for [ADR-017](../decisions/ADR-017-production-frontend.md). |

## Supporting pages

| Page | Status and scope |
| --- | --- |
| [Display Runtime](display-runtime.md) | Grid geometry, footprints, surfaces and data and command states on the display. |
| [Interaction patterns](interaction-patterns.md) | Placement, publishing, pairing, navigation, device settings, focus and touch targets. |
| [Widget catalog](widget-catalog.md) | Proposed templates and recipes by use case and footprint, with what's implemented today. |
| [Presentation design](presentation-design.md) | Proposed declarative primitives, theme roles and extension boundaries for the widget SDK. |
| [Full Page](full-page.md) | Proposed Full Page layouts and complication slots. |
| [Visual validation](validation.md) | Reference views and review checks for real screens. |
| [Sketch build log](sketch-log.md) | History: how the Sketch files were built and reviewed, 21–23 November 2026. Several entries are superseded. |

## What's already decided elsewhere

- Displays use [calibrated fixed grids](../decisions/ADR-001-fixed-grid.md) and [persistent manual placement](../decisions/ADR-002-manual-placement.md). Orientation is a display setting under [ADR-019](../decisions/ADR-019-display-level-orientation.md). Displays have their own ordered pages and a designated Home under [ADR-004](../decisions/ADR-004-page-navigation.md).
- [Backgrounds](../decisions/ADR-005-backgrounds.md) are separate from widget placement.
- [ADR-009](../decisions/ADR-009-mvp-display-lifecycle.md) and [ADR-012](../decisions/ADR-012-mvp-display-contract.md) define pairing, publication, stale values, command feedback and revocation.
- [ADR-011](../decisions/ADR-011-mvp-frontend-display-authoring.md) defines the shared renderer, the device-settings boundary and Studio editing. [ADR-013](../decisions/ADR-013-mvp-widget-format-and-identity.md) defines the widget format. The [broader SDK runtime](../decisions/ADR-007-presentation-runtime.md) remains proposed.
- [ADR-015](../decisions/ADR-015-v1-household-authority.md) defines Owner and Editor; [ADR-018](../decisions/ADR-018-integration-write-policy.md) moves device control to a per-integration Owner setting.
- [ADR-017](../decisions/ADR-017-production-frontend.md) sets the production stack: React, TypeScript, Vite and Tailwind; shadcn/ui (Base UI) in Studio; Base UI directly on the display; one shared renderer without shadcn/ui.

## Superseded

The Design Language v0.1 proposal (charcoal and apricot, 19 November 2026) is replaced by the [design direction](direction.md). Its token page and Admin Studio page were removed on 24 November 2026; the generated tokens and the component map in the [handoff](handoff/README.md) replace them. Earlier versions remain in git history.

## Studio reference

NetBird's grouped navigation, compact administration surfaces, concise headers, filter chips and contextual row menus are reference patterns. Haku has its own colours, icons, typography, layout details and content. [Sidebar redesign](https://netbird.io/knowledge-hub/dashboard-sidebar-redesign) · [Table and layout update](https://netbird.io/knowledge-hub/dashboard-simplified-layout)

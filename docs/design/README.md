# Haku Design Language v0.1

**Status:** Proposed visual design · **Source:** Project-owner design brief, 19 November 2026

Haku should feel like a quiet control room: precise enough for managing infrastructure and warm enough to live on a screen all day. Use a charcoal foundation, a restrained warm accent, and clear typography. Give each screen one visual hierarchy and each control an understandable state.

| Surface | Design intent |
| --- | --- |
| Admin Studio | A compact workspace for finding displays, managing integrations, editing pages, and publishing changes. Lead with clear navigation, tables, and contextual controls. |
| Display Runtime | A calibrated screen designed to be read at a glance and used by touch or keyboard. Give widgets room, keep navigation quiet, and put device settings in an overlay. |
| First-party and community widgets | Express identity through the same semantic roles, supported footprints, and Haku-rendered presentation primitives. |

## What is already decided

This proposal adds a visual language. It leaves the [accepted decision log](../decisions/README.md) authoritative.

- Displays use [calibrated fixed grids](../decisions/ADR-001-fixed-grid.md) and [persistent manual placement](../decisions/ADR-002-manual-placement.md). [Orientation variants](../decisions/ADR-003-orientation-variants.md) share instances. Displays have their own ordered pages and designated Home under [ADR-004](../decisions/ADR-004-page-navigation.md).
- [Backgrounds](../decisions/ADR-005-backgrounds.md) are separate from widget placement.
- [ADR-009](../decisions/ADR-009-mvp-display-lifecycle.md) defines the launch URL, pairing, whole-display publication, and control grants. [ADR-012](../decisions/ADR-012-mvp-display-contract.md) defines stale values, command feedback, and revocation.
- [ADR-011](../decisions/ADR-011-mvp-frontend-display-authoring.md) defines the shared renderer, device-settings boundary, and Studio editing. [ADR-013](../decisions/ADR-013-mvp-widget-format-and-identity.md) accepts a small, composable widget format. The [broader SDK runtime](../decisions/ADR-007-presentation-runtime.md) remains proposed.

Palette values, typography, screen and navigation structures, component names, recipes, and visual QA scenarios below are candidates. The brief's pairing sketch is adapted to the accepted Studio-issued link or QR flow. Full Page compositions and typed slots remain a proposed direction.

## Production implementation

Implement approved Sketch designs using shared semantic tokens. Studio themes shadcn/ui’s Base UI components with those tokens. Display Runtime styles Base UI controls directly for the calibrated kiosk. Both clients use the shared renderer for widget presentations. [ADR-017](../decisions/ADR-017-production-frontend.md) records the stack and the review and release sequence.

## Studio reference

Use NetBird’s grouped navigation, compact administration surfaces, concise headers, filter chips, and contextual row menus as reference patterns. Haku has its own colors, icons, typography, layout details, and content. The reference is based on NetBird’s public materials. [Sidebar redesign](https://netbird.io/knowledge-hub/dashboard-sidebar-redesign) · [Table and layout update](https://netbird.io/knowledge-hub/dashboard-simplified-layout)

## Design sections

| Section | Scope |
| --- | --- |
| [Tokens](tokens.md) | Colors, typography, density, spacing, motion, and contrast |
| [Admin Studio](admin-studio.md) | Shell, reusable interface components, tables, forms, and editor |
| [Display Runtime](display-runtime.md) | Calibrated layouts, surface treatments, widget anatomy, and states |
| [Interactions](interaction-patterns.md) | Publishing, pairing, keyboard and touch, navigation, and overlays |
| [Widget catalog](widget-catalog.md) | Proposed templates and recipes by use case and footprint |
| [Implementation handoff](handoff/README.md) | Generated tokens, the DS → shadcn/ui component map and reference screens for ADR-017 |
| [Sketch direction](direction.md) | Draft direction for the Haku DS and Haku Flows Sketch files: system structure, review decisions, sample cast and cleanup log |
| [Presentation design](presentation-design.md) | Declarative primitives, theme roles, and extension boundaries |
| [Full Page](full-page.md) | Curated compositions, complications, and readability |
| [Visual validation](validation.md) | Reference views, MVP design checks, and choices to review |

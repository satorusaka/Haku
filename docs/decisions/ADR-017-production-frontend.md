# ADR-017 · Production frontend stack

**Status:** Accepted. [ADR-022](ADR-022-studio-component-system.md) supersedes the Studio component choice, the Studio token scope, and the Studio visual acceptance guidance in this record. The production stack, shared renderer, Server v1 baseline, and cutover criteria continue to apply.

The original decision is preserved below for context. Follow [ADR-022](ADR-022-studio-component-system.md) and the [current handoff](../design/handoff/README.md) for Studio implementation.

## Context

The Vue Studio and Display Runtime currently ship as Server v1 reference clients. They exercise v1 pairing, authoring, publication, device control, and offline recovery. The production clients will implement the approved Sketch designs and use those workflows as a behavioral baseline.

## Decision

- Use React, TypeScript, Vite, and Tailwind CSS in both production clients. Keep the existing npm workspaces.
- Use shadcn/ui’s Base UI variant in Studio. Theme the components with Haku’s Sketch-derived semantic tokens.
- Use Base UI directly in Display Runtime for controls that need its interaction primitives. Style the controls for Haku’s calibrated, touch-oriented display. Keep shadcn/ui scoped to Studio.
- Share semantic tokens and one Haku React widget renderer across Studio preview, the fixture display, and Display Runtime. Keep shadcn/ui outside the shared renderer. The renderer consumes versioned declarative widget documents and emits action intents. Studio preview simulates those intents and Display Runtime uses the existing v1 action path.
- Keep the page ownership, authoring, and widget model in [ADR-011](ADR-011-mvp-frontend-display-authoring.md), the [presentation specification](../sdk/presentation.md), and Server v1 API and display contracts.

## Delivery and cutover

The owner’s approval of the first Studio-to-display flow in the [Sketch handoff](https://linear.app/haku-displays/issue/HAK-23/review-visual-drafts-and-prepare-the-developer-handoff) starts implementation. The first flow edits and previews a Grid page with a light widget, publishes it, and verifies it on a paired display. Extend the UI in approved slices.

Keep packaging the Vue reference clients until the production clients cover the release workflows and pass v1 Chromium and physical kiosk acceptance. Verify pairing, publication, navigation, control, stale states, offline reload and recovery, and calibration and touch at the 800 × 480 reference size. Reuse the [Server v1 client verification](../proposals/server-v1/delivery.md) as the regression baseline.

**Display Runtime cutover, 27 November 2026.** The project owner decided to make the React Display Runtime the only Display Runtime ahead of the physical kiosk run. Haku deletes the Vue Display Runtime rather than keeping it as a fallback, so later Display Runtime work starts from the React client. The React runtime passed the v1 Chromium acceptance before the change: the disposable rehearsal covered pairing, publication, navigation, control, stale states, offline reload and recovery, and revocation, and the [Server v1 client verification](../proposals/server-v1/delivery.md) ran against it. The 800 × 480 physical kiosk acceptance for calibration and touch remains open in [HAK-85](https://linear.app/haku-displays/issue/HAK-85/verify-and-cut-over-the-reference-clients). The Vue reference Studio stays packaged until the production Studio cutover.

**Studio cutover, 27 November 2026.** The owner confirmed the physical kiosk acceptance and approved packaging React Studio. The Haku image now serves `studio-web` at `/studio/`, and the server opens its shell for every Studio route. The Vue reference Studio and the Vue renderer and fixture packages are deleted. The v1 client verification drives React Studio and the React Display Runtime. The reference Studio's copy of a page to another display has no Studio control yet; Editors can still copy through the v1 API.

## Alternatives and consequences

Carrying the Vue reference screens into the production design would retain their existing component implementation. Using shadcn/ui in both clients would give them the same component implementations. The selected stack gives Studio reusable admin controls and lets the kiosk tune its controls independently. Maintaining a shared renderer and semantic tokens keeps widget layout and behavior aligned while the two app shells evolve separately.

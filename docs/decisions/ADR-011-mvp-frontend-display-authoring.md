# ADR-011 · MVP frontend, page ownership, and widget rendering

**Status:** Accepted. The frontend stack decision for the production clients is superseded by [ADR-017](ADR-017-production-frontend.md). This record still describes the Vue reference clients and the accepted page ownership, authoring, and widget rendering model.

## Context

Haku needs a browser editor and a dedicated display runtime. Studio preview and the display need to agree on the layout and widget behavior. The owner also needs to reuse a page across displays and then configure each copy independently.

## Decision

- Use Vue 3, Vite, and TypeScript in Studio and the display runtime, with a shared Haku renderer. Both apps can use [UI SDK](https://ui-sdk.dev/) for menus, dialogs, and settings controls.
- Offer device settings on the display. Edit widget configuration, resource bindings, and page layouts in Studio, then publish through the whole-display workflow.
- Each display owns its pages. Copying a page to another display creates an independent page on the destination.
- Define built-in MVP widgets using a small, versioned declarative format. Studio preview and the display render those definitions through the shared Haku renderer.

## Alternatives and consequences

Separate preview and runtime renderers would need to reproduce layout and interaction behavior in two places. Linking one editable page across displays would change the publication scope of ordinary page edits. The chosen model keeps page copies independent and lets their instances still use the same reusable widget definitions.

The widget document is independent of Vue and UI SDK. Haku owns the renderer that interprets it. [ADR-013](ADR-013-mvp-widget-format-and-identity.md) records the MVP composition model. The exact schema and primitive fields, UI SDK version and usage details, and the wider public extension SDK remain open. See the [frontend architecture](../architecture/overview.md#mvp-frontend), [display system](../architecture/display-system.md), and [presentation specification](../sdk/presentation.md).

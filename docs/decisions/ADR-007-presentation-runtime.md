# ADR-007 · Declarative SDK presentation runtime

**Status:** Superseded by [ADR-031](ADR-031-widget-sdk-and-style-system.md) on 29 November 2026. Previously Proposed.

## Context

Components need enough flexibility for compact controls, calendar lists, media controls, and Full Page clocks. Haku also needs consistent, themeable rendering and predictable costs on dedicated displays.

## Proposal

Use one public SDK for first-party and community components. Compile templates and TypeScript composition builders to versioned, validated presentation trees. A trusted renderer interprets those trees, bounded expressions, and bindings. Send actions through the server. Keep executable integration adapters in their own trust boundary.

## Alternatives and consequences

Generating trees from extension code on each data update would allow more dynamic structure and require runtime isolation and performance controls. Arbitrary frontend extensions would give authors more UI control while weakening consistency and requiring a separate isolation model. Static trees constrain authors, so the primitive catalog and tooling need validation with representative components before stabilizing the contract.

[ADR-011](ADR-011-mvp-frontend-display-authoring.md) and [ADR-013](ADR-013-mvp-widget-format-and-identity.md) accept the narrower MVP format for composing built-in widgets from a small set of primitives. This record still covers the proposed broader SDK and authoring model. See the [runtime proposal](../proposals/presentation-runtime.md).

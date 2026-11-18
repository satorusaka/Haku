# ADR-005 · Backgrounds as a separate capability

**Status:** Accepted

## Context

Owners need backdrops such as colors or photos that can sit underneath the layout and change independently of widgets.

## Decision

Model a page background as a separate platform capability. Background resources do not occupy a grid placement.

## Alternatives and consequences

Modeling a backdrop as a widget would couple background selection to placement and layering. Separation allows an integration to contribute a background provider independently of visual components. Inheritance, providers, and readability policy can evolve without changing the placement model.

See [backgrounds and themes](../architecture/visual-system.md).

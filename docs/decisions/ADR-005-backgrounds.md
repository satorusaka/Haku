# ADR-005 · Backgrounds as a separate capability

**Status:** Accepted

## Context

Owners need backdrops such as colors or photos that can sit underneath the layout and change independently of widgets.

## Decision

Model a page background as a separate platform capability. Background resources do not occupy a grid placement.

**Amended 22 December 2026 (HAK-569).** A Full Page widget can ask for the background behind it: the plain theme canvas, a shader in its data's colours, or its own photo. The host draws that in the page background's place, in the order widget, page, display, so a page or cover shows exactly one background. Before this the widget painted its own over the wallpaper, which showed through when stale data faded the widget.

## Alternatives and consequences

Modeling a backdrop as a widget would couple background selection to placement and layering. Separation allows an integration to contribute a background provider independently of visual components. Inheritance, providers, and readability policy can evolve without changing the placement model.

See [backgrounds and themes](../architecture/visual-system.md).

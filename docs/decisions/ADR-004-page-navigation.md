# ADR-004 · Display pages and Home navigation

**Status:** Accepted

## Context

Each display needs a navigation order and a stable Home destination while keeping page content inside its dedicated viewport.

## Decision

Give each display its own horizontally navigable pages and a designated Home page independent of order. Support left and right swipes on touch displays. Exclude proximity-triggered automatic page switching.

## Alternatives and consequences

A vertically scrolling dashboard would change the fixed-page experience. Using the first page as Home would couple two independent choices. The display must store order and Home separately. Non-touch controls, interaction arbitration, inactivity behavior, and event-driven rules remain open.

See the [display system](../architecture/display-system.md) and [Context Engine](../architecture/context-engine.md).

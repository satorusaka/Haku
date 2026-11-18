# ADR-001 · Fixed calibrated display layouts

**Status:** Accepted

## Context

Dedicated displays have known geometry, and owners want dependable placement at sizes such as 800 × 480 CSS pixels. Responsive dashboard patterns can shift content or introduce page scrolling when space changes.

## Decision

Use calibrated, fixed-size layouts with a near-square logical grid. Use 10×6 as the reference for an 800×480 landscape display. Preserve placement if the viewport changes. Uniform scaling is a fallback for slight mismatches, with a recalibration warning when appropriate.

## Alternatives and consequences

Responsive reflow was ruled out because it would break the configured arrangement. Fixed geometry keeps page contents predictable, but requires calibration and sizing checks. Scaling may affect legibility and touch targets. Tolerances and larger mismatches remain open.

See the [display system](../architecture/display-system.md).

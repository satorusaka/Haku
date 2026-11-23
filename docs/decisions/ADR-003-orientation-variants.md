# ADR-003 · Orientation-specific layout variants

**Status:** Accepted. Per-page enablement of a second orientation would be superseded by the proposed [ADR-019](ADR-019-display-level-orientation.md).

## Context

Portrait and landscape can require different arrangements for the same screen content. Separate copies of every component would force duplicate configuration.

## Decision

Keep one orientation by default. Let the user explicitly enable a second layout variant with independent placements and footprints for the same Page and Component Instances.

## Alternatives and consequences

Automatic rotation and reflow would change arrangements. Fully duplicated pages would create divergent settings. Shared instances preserve bindings across orientations and require each variant to be validated separately. Missing or invalid placements can be shown as Unplaced while editing.

See the [display system](../architecture/display-system.md).

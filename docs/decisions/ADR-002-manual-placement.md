# ADR-002 · Persistent manual grid placement

**Status:** Accepted

## Context

Owners want a predictable arrangement, including intentionally empty cells. Compaction would move neighboring widgets after routine changes.

## Decision

Snap manual placements to grid cells. Keep empty cells, reject overlaps and out-of-bounds placements, and preserve other placements when removing a component.

## Alternatives and consequences

Automatic compaction and unrestricted freeform positioning were considered. The chosen grid requires users to arrange components deliberately and requires editor and stored-layout validation. Explicit arrange or swap tools can be evaluated separately.

See the [display system](../architecture/display-system.md).

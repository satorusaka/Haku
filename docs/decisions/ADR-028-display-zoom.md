# ADR-028 · Display zoom changes the grid

**Status** · Accepted by the project owner on 29 November 2026. Implementation pending ([HAK-108](https://linear.app/haku-displays/issue/HAK-108)). The calibration mismatch between the designs and the contract stays open in the [display system](../architecture/display-system.md#calibration-and-reference-grid).

## Context

Displays range from small panels viewed across a room to large monitors seen up close. The 800 × 480 reference has a 10 × 6 grid, and one fixed cell size suits neither extreme.

## Decision

- Each display profile has a **zoom** of 75%, 100% (default), 125%, 150% or 200%.
- Zoom scales the cell pitch, which changes the grid. On the 800 × 480 reference the grids are about 13 × 8, 10 × 6, 8 × 4, 6 × 4 and 5 × 3. The display profile contract fixes the exact grids, rounded so that cells stay square and margins even.
- The renderer sizes type roles, icons, spacing, corner radius and touch targets from the cell pitch. A widget looks the same at every zoom, only physically larger or smaller. Authors design in cells and roles and never see zoom.
- Zoom is set in Studio as part of the display profile and takes effect when the display is published. Studio shows which widgets no longer fit and keeps them Unplaced until they're moved. The device shows the zoom but can't change it.
- Touch targets stay at least 44 × 44 CSS px at 75%. Studio doesn't offer a widget at a footprint where its controls would fall below that size.

## Alternatives

- **Pure magnification** of the 100% layout. This is simpler, but it blurs, overflows small screens and wastes space on large ones.
- **A free cell size.** This creates too many layouts to validate and design for.

## Consequences

- Layouts belong to a profile, so changing zoom can force a re-layout before publishing.
- Footprint sizes (1×1 to 6×4) keep their meaning, so packages don't change.
- The display profile contract, the Studio editor, the OpenAPI and the renderer gain the zoom field.

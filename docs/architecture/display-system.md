# Display system

## Calibration and reference grid

The confirmed design uses a fixed CSS viewport with a logical grid of near-square cells. The display profile captures orientation, viewport, grid geometry, and relevant factors such as physical size, viewing distance, and input method. Device pixel density and CSS viewport dimensions are distinct. Calibration controls, recommended profiles, and touch-target thresholds are open.

The reference landscape viewport is 800 × 480 CSS pixels with 10 columns and 6 rows. Using illustrative padding of 12 px on each edge and gaps of 8 px gives cells about 70.4 × 69.3 px. These dimensions illustrate the calculation and can vary by profile.

```text
cellWidth  = (viewportWidth  - 2 × horizontalPadding - (columns - 1) × horizontalGap) / columns
cellHeight = (viewportHeight - 2 × verticalPadding   - (rows    - 1) × verticalGap) / rows
```

When a viewport differs slightly from calibration, preserve its placements, allow uniform scaling as a fallback, and flag the need for recalibration. The scale tolerance, treatment of larger mismatches, and behavior when no variant exists for the current orientation remain open. Scaling also scales touch targets and may introduce blur.

## Placement and orientation

Users place components manually on snapped grid cells. Empty cells persist and removing a component leaves its neighbors in place. Check grid bounds, overlap, supported footprints, minimum usable size, and presentation compatibility for both editor changes and stored layouts. Examples of candidate footprints are 1×1, 2×1, 2×2, 4×2, 4×4, and 6×4. Explicit swapping or arranging commands remain proposals.

A page starts with one orientation. An explicitly enabled second variant can hold independent placements and footprints for the same instances. A 10×6 landscape placement can have a 6×10 portrait counterpart. A generated starting layout is a draft, and invalid or missing placements appear as **Unplaced** in the editor. Configuration and bindings stay shared. Switching orientations uses the applicable configured variant without automatic reflow.

## Page layout families

| Family | Intended use and status |
| --- | --- |
| Grid | The confirmed manual placement model and primary everyday layout. |
| Composed | Preferred curated arrangements with compatible slots, such as a focus area plus a stack. Exact templates are proposed. |
| Full Page | Preferred name for a layout with one primary full-screen component, such as a clock face. Named complication slots are a preferred component feature. |
| Split | Preferred family with two adjustable regions. Ratios, nesting, contents, and placement constraints remain open. |

## Navigation

Displays have their own page order and a designated Home page, which can be anywhere in the order. Pages fit the viewport and navigate horizontally, with left and right swipes on touch displays. Non-touch controls, indicators, gesture arbitration with sliders or internal collections, and an optional return to Home after inactivity need further design. Recovery from a server disconnect, caching of page definitions and assets, and reconnection behavior are also open.

See the [accepted display decisions](../decisions/README.md), [component compatibility](component-framework.md), and [Context Engine](context-engine.md).

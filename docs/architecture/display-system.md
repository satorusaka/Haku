# Display system

## MVP setup and publication

In [ADR-009](../decisions/ADR-009-mvp-display-lifecycle.md), the owner creates a one-time pairing link in Studio and opens it in the target browser. Studio can present the same URL as a QR code. The browser pairs as a display under its own identity. See the [security model](security-model.md) for the session boundary.

Studio publishes a display's pages, page order, and designated Home page as one configuration update. Validate the whole configuration before activating it. The Home page must belong to the published page set. For example, the owner can remove the old Home page and choose its replacement in the same publication. The previous configuration stays active if a publish fails validation.

## Page ownership and device settings

Under [ADR-011](../decisions/ADR-011-mvp-frontend-display-authoring.md), each display owns its pages. Copying a page creates an independent page in the destination display's draft. The copy uses new page and component instance IDs. It can continue referencing the same reusable component definitions. Studio validates placements and bindings in the destination before publication. Device control requires a new grant for copied instances under the [MVP action rules](../sdk/actions-and-permissions.md#mvp-light-permission).

The display runtime offers device settings. Widget configuration, bindings, and page layout are edited in Studio. A device settings overlay leaves the published page and its layout in place. The exact set of device settings remains open.

## Display connection

[ADR-010](../decisions/ADR-010-mvp-platform.md) uses WebSockets for live widget state and publication notices and HTTP for commands. The display connects through the owner's trusted HTTPS reverse proxy.

A proposed reconnect flow starts each connection with the active configuration revision and current widget state. If the revision differs from what the display has, it fetches the complete published configuration over HTTP. Keep the last complete pages visible while the new revision loads. Enable controls once the display has the current configuration and matching fresh state. Message shapes, connection health checks, and the ordering rules for updates during a fetch still need design.

## Offline recovery

A previously paired browser can reopen and navigate its last published pages after a browser restart while Haku is unreachable. To support that, the browser needs the display app and the last complete published configuration with the resources needed to render it. Reconnecting should refresh the published configuration and live state before controls become available again.

Recommended fallback: show cached live values only if they can be clearly identified as stale. Otherwise, show them as unavailable. Preserve widget placements and navigation in both cases. Browser cache strategy and behavior on session revocation remain open. Verify offline startup through the reference HTTPS setup on a real display.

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

Displays have their own page order and a designated Home page, which can be anywhere in the order. Pages fit the viewport and navigate horizontally, with left and right swipes on touch displays. Non-touch controls, indicators, gesture arbitration with sliders or internal collections, and an optional return to Home after inactivity need further design. If a new configuration removes the page being viewed, the fallback destination still needs to be specified.

See the [accepted display decisions](../decisions/README.md), [component compatibility](component-framework.md), and [Context Engine](context-engine.md).

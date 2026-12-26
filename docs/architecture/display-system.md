# Display system

## MVP setup and publication

Under [ADR-009](../decisions/ADR-009-mvp-display-lifecycle.md) (amended 18 December 2026), every kiosk opens the same address, `https://<haku>/display`, set once as its auto-start URL. The pairing cookie says which display a browser is, so the address never changes.

- **First launch.** A browser with no pairing shows the pairing screen: a six-character code (digits and capitals without 0, O, 1, I or L, shown as `K7Q·4MX`), a QR code that opens Studio with the code filled in, the screen's size and the server's address. The code changes every 10 minutes while the screen waits. The Owner enters the code in Studio (or picks the waiting screen from the notification tray) and adds it as a new display, sized from the screen's report, or onto an existing one. The screen then collects its pairing, calibrates (ADR-028) and opens Home when a publication is available.
- **Later launches.** `/display` opens the runtime for the paired display. Offline, it opens the display this browser last showed from its saved pages.
- **Lost session, unpairing or replacement browser.** The browser shows the pairing screen again. Adding it onto the existing display ends that display's previous pairing and keeps its published configuration. A display can also be created in Studio without a screen and paired later the same way.

Waiting screens are capped: a few requests a minute from one address, at most 20 waiting at once, and a request ends a minute after its screen stops checking in. An approval nobody collects lapses after two minutes. See the [security model](security-model.md#mvp-display-sessions) for the session boundary.

Studio publishes a display's pages, page order, and designated Home page as one configuration revision. Validate the whole configuration before activating the complete revision in one operation. The Home page must belong to the published page set. For example, the owner can remove the old Home page and choose its replacement in the same publication. The previous configuration stays active if a publish fails validation.

## Page ownership and device settings

Under [ADR-011](../decisions/ADR-011-mvp-frontend-display-authoring.md), each display owns its pages. Copying a page creates an independent page in the destination display's draft. The copy uses new page and component instance IDs. It can continue referencing the same reusable component definitions. Studio validates placements and bindings in the destination before publication. Device control requires a new grant for copied instances under the [MVP action rules](../sdk/actions-and-permissions.md#mvp-light-permission).

The display runtime offers device settings. Widget configuration, bindings, and page layout are edited in Studio. A device settings overlay leaves the published page and its layout in place. The exact set of device settings remains open.

## Display connection

[ADR-010](../decisions/ADR-010-mvp-platform.md) uses WebSockets for live widget state and publication notices and HTTP for commands. The display connects through the owner's trusted HTTPS reverse proxy.

Under [ADR-012](../decisions/ADR-012-mvp-display-contract.md), the WebSocket announces the active revision on connection and reconnect and sends current widget state tagged with that revision. On a publication notice, fetch the complete new revision over HTTP. Keep the last complete layout visible until the replacement is ready. Apply widget values only to the matching revision and enable a control only after fresh state is available for that widget. While the display is catching up, controls stay disabled. The [MVP implementation handoff](../proposals/mvp-data-and-message-contracts.md#4-display-websocket-and-reconnect) defines the message envelope, heartbeat defaults, and how to handle overlapping fetches.

## Offline recovery

A previously paired browser can reopen and navigate its last published pages after a browser restart while Haku is unreachable. Retain the display app and resources required to render its last complete configuration. Display saved provider-reported values from that configuration with a Stale indicator. When no reported value was saved, show Unavailable. Keep optimistic changes and command progress out of the offline cache.

On reconnect, refresh the active configuration and widget state before enabling controls. If Haku explicitly confirms revocation, clear the pairing's cached pages and values and return to the pairing screen. An outage alone preserves the cache. Verify offline startup through the reference HTTPS setup on a real display.

## Calibration and reference grid

The confirmed design uses a fixed CSS viewport with a logical grid of near-square cells. The display profile captures orientation, viewport, grid geometry, and relevant factors such as physical size, viewing distance, and input method. Device pixel density and CSS viewport dimensions are distinct. Calibration controls, recommended profiles, and touch-target thresholds are open.

The reference landscape viewport is 800 × 480 CSS pixels with 10 columns and 6 rows, 12 px padding on each edge and 8 px gaps, which gives cells of about 70.4 × 69.3 px.

**Generated grids.** Grids are generated from the screen size and the display's zoom ([ADR-028](../decisions/ADR-028-display-zoom.md#generated-grids)). Padding and gaps are fixed at 12 px and 8 px. The project owner chose the contract's values over the earlier Sketch spacing (15/11 px padding, 10 px gaps) on 30 November 2026, and the designs follow the contract.

```text
cellWidth  = (viewportWidth  - 2 × horizontalPadding - (columns - 1) × horizontalGap) / columns
cellHeight = (viewportHeight - 2 × verticalPadding   - (rows    - 1) × verticalGap) / rows
```

When a viewport differs slightly from calibration, preserve its placements, allow uniform scaling as a fallback, and flag the need for recalibration. The scale tolerance and treatment of larger mismatches remain open. Every page has a layout for each orientation the display enables. A display usually has one; calibrating a screen of the other shape switches it unless the person keeps both, and Studio can remove or add a layout. Calibrating refits the published pages and the draft separately and puts the refitted published pages live at once. Scaling also scales touch targets and may introduce blur.

## Placement and orientation

Users place components manually on snapped grid cells. Empty cells persist and removing a component leaves its neighbors in place. Check grid bounds, overlap, supported footprints, minimum usable size, and presentation compatibility for both editor changes and stored layouts. Examples of candidate footprints are 1×1, 2×1, 2×2, 4×2, 4×4, and 6×4. Explicit swapping or arranging commands remain proposals.

Under [ADR-019](../decisions/ADR-019-display-level-orientation.md), the display profile sets which orientations a display supports, and every page has a layout for each of them. A 10×6 landscape placement can have a 6×10 portrait counterpart for the same instances. Enabling a second orientation generates a draft layout for every page. Widgets without a place in it are unplaced: they can be parked anywhere on the canvas, outside the pages. A widget placed in no layout is on the **work board**, stays in the draft and is left out of publishing. Configuration and bindings stay shared. The display uses the layout that matches its viewport, without automatic reflow.

## Page layout families

| Family | Intended use and status |
| --- | --- |
| Grid | The confirmed manual placement model and primary everyday layout. |
| Composed | Preferred curated arrangements with compatible slots, such as a focus area plus a stack. Exact templates are proposed. |
| Full Page | Preferred name for a layout with one primary full-screen component, such as a clock face. Named complication slots are a preferred component feature. |
| Split | Preferred family with two adjustable regions. Ratios, nesting, contents, and placement constraints remain open. |

## Navigation

Displays have their own page order and a designated Home page, which can be anywhere in the order. Pages fit the viewport and navigate horizontally, with left and right swipes on touch displays. Non-touch controls, indicators, gesture arbitration with sliders or internal collections, and an optional return to Home after inactivity need further design. When a new revision arrives, stay on the current page if it still exists. Otherwise, open the Home page in the new revision.

See the [accepted display decisions](../decisions/README.md), [component compatibility](component-framework.md), and [Context Engine](context-engine.md).

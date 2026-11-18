# Display Runtime

**Proposed presentation ·** [Design Language v0.1](README.md)

Give the calibrated page to the widgets. Keep page navigation, connection status, and settings available without a permanent Studio-style shell. Use the shared theme roles with type and target sizes chosen for the viewing distance, pixel density, and input method. A large wall screen needs hierarchy and breathing room. A compact touchscreen needs usable controls and carefully limited content.

## Fixed grid and density

The [display system](../architecture/display-system.md) owns geometry. Its 800×480 CSS px reference uses 10 columns × 6 rows. The illustration below assumes 12 px outer padding and 8 px gaps. A placement keeps its geometry during loading, offline states, errors, resizing of the actual viewport, and changes in the values it shows. Follow the accepted calibration behavior when the viewport differs.

| Candidate footprint | Approx. reference size | Useful content |
| --- | --- | --- |
| XS · 1×1 | 70×69 px | A short value, binary state, or one action |
| XS Wide · 2×1 | 149×69 px | Icon, concise label and value, or a single control |
| Small · 2×2 | 149×147 px | Identity, primary value or state, and one action or supporting item |
| Medium · 4×2 | 306×147 px | A primary value with a few supporting rows or one small chart |
| Large · 4×4 | 306×301 px | More detailed but bounded list, chart, artwork, or controls |
| XL · 6×4 | 462×301 px | A focal composition with distinct regions |

Try 14–22 px for compact primary values, 22–32 px in Small, 24–42 px in Medium, and 32–56 px in Large. Supporting labels typically start between 11 and 18 px. These ranges are mockup starting points. Test actual screens and trim secondary content when it crowds the focal content. Preserve identity and units where omission would change the meaning. [Full Page](full-page.md) has a separate composition model.

## Tile anatomy and surfaces

A tile can contain identity, a focal value or control, supporting content, and metadata or an action. A small tile may only need one or two zones. Use an obvious touch target for the primary action, keep metrics aligned as digits change, and give important labels explicit line limits. A widget declares which footprints it supports.

| Surface | Proposed use |
| --- | --- |
| Card | Quiet neutral backing for controls and high-information content |
| Glass | Translucent backing for images when contrast and performance permit, with an opaque fallback |
| Clear | Minimal backing for clock, weather, or ambient layouts. Use local scrims or text backings when needed. |

A page-level default and compatible widget override are candidates. Keep themes, page backgrounds, and widget content separate. Optional Ambient and Interactive presentations belong to the component. Ambient favors focal content and stillness. Interactive adds visible affordances and clear feedback where useful.

## Data and command states

| State | Treatment |
| --- | --- |
| Loading or refreshing | Reserve the final layout. Use a quiet skeleton for first load and keep prior content when refreshing. |
| Ready | Show reported data and authorized actions. Use words or meaningful icons with color. |
| Stale | Preserve the last reported value, label it Stale, and show freshness when useful. After an offline restart this follows the accepted cache behavior. |
| Unavailable | Show short explanatory text in the same footprint when usable data is absent. A device outage keeps the widget in place. |
| Error or setup required | Show a specific local reason or a Studio setup hint. Keep editing in Studio. |
| Action pending or failed | Present alongside data state. For the MVP light, reflect the requested state immediately, show Pending only after a delay, and correct the control if the reported outcome differs. Show failure or an unconfirmed result locally. |

The [display contract](../decisions/ADR-012-mvp-display-contract.md) governs cache, readiness, and commands. Do not re-enable a control until the display has matching fresh state and the server-authorized interaction is available. Expose device settings over the page. Keep modal focus, keyboard navigation, touch targets, and gestures consistent with the [interaction patterns](interaction-patterns.md).

Test bright and dark imagery, low-powered devices, and the intended viewing distance. Favor stable values and restrained animation. Avoid relying on high-cost blur or background effects for legibility.

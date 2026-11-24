# Interaction patterns

**Status:** Proposed interaction treatments, updated 24 November 2026. See the [design direction](direction.md).

| Workflow | Proposed interaction | Architecture boundary |
| --- | --- | --- |
| Place and move a widget | Snap a preview to valid cells. Show an outline plus a reason for an invalid drop. Offer an equivalent non-drag placement path, such as keyboard movement and an explicit position field. | Manual placements and empty cells persist. No automatic shifting. |
| Resize or change orientation | Show only supported footprints and preview the selected footprint. The canvas Landscape / Portrait toggle switches every page; widgets without a place float as Unplaced on the canvas. | Orientation is a display setting with a layout per enabled orientation ([ADR-019](../decisions/ADR-019-display-level-orientation.md)). Unplaced widgets block publishing. |
| Preview and publish | Preview the calibrated canvas, stage edits, show field-level validation, then publish the display from Review & publish. Keep the Live and Draft indicators distinct. | Pages, order, and Home go live as one revision. Preview actions are simulated. |
| Pair and replace a browser | Studio offers copyable link, QR code, expiry, and status. The display confirms pairing. Provide a clear fresh-link path if its session is lost. | The one-time code uses the permanent display URL. Replacing the pairing keeps the logical display and its publication. |
| Navigate a display | Support the accepted horizontal touch swipe and provide an explicit navigation option for keyboard or non-touch use. Reserve widget-local gestures for controls that need them. | When a page disappears after sync, use the new Home. Proximity-based switching is excluded. |
| Open device settings | Swipe down from a thin top-edge zone (so it doesn't clash with sliders), or use a keyboard shortcut. The settings sheet drops from the top over the stable page. | Display-side settings are device settings. Page, binding, and widget edits belong to Studio. |
| Act on a light | Use an explicit, labeled control with distinct states. Keep failure feedback local. An immediate optimistic state can be corrected by the reported result. When device control is off, show a read-only readout instead. | The server checks the active revision, instance, binding and the integration's device-control setting ([ADR-018](../decisions/ADR-018-integration-write-policy.md)). Pending is delayed. |

Dialogs and drawers need an accessible name, a predictable focus order, a visible dismiss path when safe, and focus restoration on exit. Keep primary actions visible without hover. Preserve the user's place when filtering, completing a row action, or closing an inspector. Use confirmation for actions such as revocation or deletion when the result warrants it.

On dedicated displays, aim for 44×44 CSS px targets or a profile-tested equivalent for frequent actions, especially the light control. This is a design target, distinct from [WCAG 2.2's AA minimum](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html). Keep controls reachable with keyboard and reduced motion. A gesture or a color cue should have another way to read or invoke the same meaning.

Open decisions include the exact gesture negotiation between page swipes and widget controls and the device settings inventory. The narrow Studio layout is designed (Flows page 11). See the [display system](../architecture/display-system.md) and [MVP action contract](../sdk/actions-and-permissions.md).

# Interaction patterns

**Status:** Proposed interaction treatments, updated 24 November 2026. See the [design direction](direction.md).

| Workflow | Proposed interaction | Architecture boundary |
| --- | --- | --- |
| Place and move a widget | Snap a preview to valid cells. Show an outline plus a reason for an invalid drop. Offer an equivalent non-drag placement path, such as keyboard movement and an explicit position field. | Manual placements and empty cells persist. No automatic shifting. |
| Resize or change orientation | Show only supported footprints and preview the selected footprint as an outline, with the handle on its corner. The widget and its selection ring [glide to the new size](../sdk/widgets/motion.md#changing-size) on release. The canvas Landscape / Portrait toggle switches every page; widgets without a place float on the canvas as the work board, which publishing leaves out, keeping the footprint they last had, and go back on a page at that size. | Orientation is a display setting with a layout per enabled orientation ([ADR-019](../decisions/ADR-019-display-level-orientation.md)). Unplaced widgets don't block publishing. |
| Add widgets and pages | The Add widgets picker shows every size a widget offers, its default first, and adds each pick at its size. Its sidebar groups widgets by connected integration, then built-in ones by kind; a widget several integrations can fill is under each of them. A page's menu offers Delete page (not on the last page); the draft's undo brings it back until the next publish, and Home moves to the next page. | A deleted page's widgets go with it. Nothing changes on the display until Review & publish. |
| Preview and publish | The editor previews widgets with each bound resource's current report, refreshed every 5 seconds while it is open. Shader pickers show still pictures of the real shaders, recoloured toward the chosen colours. Preview the calibrated canvas, stage edits, show field-level validation, then publish the display from Review & publish. Keep the Live and Draft indicators distinct. | Pages, order, and Home go live as one revision. Preview actions are simulated. |
| Pair and replace a browser | Studio offers copyable link, QR code, expiry, and status. The display confirms pairing. Provide a clear fresh-link path if its session is lost. | The one-time code uses the permanent display URL. Replacing the pairing keeps the logical display and its publication. |
| Navigate a display | Support the accepted horizontal touch swipe and provide an explicit navigation option for keyboard or non-touch use. Reserve widget-local gestures for controls that need them. | When a page disappears after sync, use the new Home. Proximity-based switching is excluded. |
| Open device settings | Swipe down from a thin top-edge zone (so it doesn't clash with sliders), or use a keyboard shortcut. The settings sheet drops from the top over the stable page. | Display-side settings are device settings. Page, binding, and widget edits belong to Studio. |
| Act on a light | Use an explicit, labeled control with distinct states. Keep failure feedback local. An immediate optimistic state can be corrected by the reported result. When device control is off, show a read-only readout instead. | The server checks the active revision, instance, binding and the integration's device-control setting ([ADR-018](../decisions/ADR-018-integration-write-policy.md)). Pending is delayed. |

Dialogs and drawers need an accessible name, a predictable focus order, a visible dismiss path when safe, and focus restoration on exit. Keep primary actions visible without hover. Preserve the user's place when filtering, completing a row action, or closing an inspector. Use confirmation for actions such as revocation or deletion when the result warrants it.

On dedicated displays, aim for 44×44 CSS px targets or a profile-tested equivalent for frequent actions, especially the light control. This is a design target, distinct from [WCAG 2.2's AA minimum](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html). Keep controls reachable with keyboard and reduced motion. A gesture or a color cue should have another way to read or invoke the same meaning.

Open decisions include the exact gesture negotiation between page swipes and widget controls and the device settings inventory. The narrow Studio layout is designed (Flows page 11). See the [display system](../architecture/display-system.md) and [MVP action contract](../sdk/actions-and-permissions.md).

## Studio's shell and loading pages

- **One shell.** The top bar and sidebar are one route around every page (`studio-shell.tsx`), so moving between pages never redraws them. A page gives its name to the shell with `PageName`; it doesn't draw a shell of its own.
- **Collapsed sidebar.** A section with its own pages opens them in a menu beside its icon, on hover, click or the keyboard. Other items show their name as a tooltip.
- **Motion.** Sidebar sections open and close in 200 ms on `--haku-sidebar-ease`, and the page area changes without a transition. With reduced motion, everything changes at once.
- **Every page has a skeleton** (`features/skeletons`, named in `pages.ts`). It covers the page's code and its data. The real title, search and buttons show at once, and only data is a placeholder.
- **Nothing moves.** Placeholders have the rows, columns and lines of what replaces them: use `TextSkeleton` in the text's own size. `visual/loading.visual.ts` fails when something moves more than 1 px.
- **Quick pages show no skeleton.** Placeholders fade in after 150 ms.
- **Refreshing keeps what's there.** Only a first load shows placeholders. A detail page takes its name from the list it was opened from.
- **Small waits stay small.** A dialog or a button shows its own spinner.
- **First load.** A browser that was signed in opens into the same frame, first from `index.html`, then with the page's skeleton. Anyone else sees an empty page until sign-in.

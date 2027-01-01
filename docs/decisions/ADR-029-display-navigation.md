# ADR-029 · Display navigation: settings page and edge controls

**Status** · Accepted by the project owner on 29 November 2026. Decided in [HAK-109](https://linear.app/haku-displays/issue/HAK-109); implemented in HAK-127 and HAK-128. Supersedes the top-edge swipe to device settings in the [Display Runtime design](../design/display-runtime.md) and settles the navigation questions [ADR-004](ADR-004-page-navigation.md) left open. Amended on 6 December 2026: Unpair needs a confirmation but no long press. Amended on 18 December 2026 (HAK-414): edge taps no longer show the controls; a swipe up from the bottom edge does. Amended on 22 December 2026 (HAK-556): one PIN for the household instead of one per display. Amended on 2 January 2027 (HAK-846): a page change is applied once its slide has ended; details are in the [Display Runtime design](../design/display-runtime.md).

## Context

Displays are touch-first, with horizontal swipes between pages. Device settings open with a swipe down from a thin top edge, which is hard to find. Controls for non-touch use, page indicators and swipes that compete with sliders were left open.

## Decision

- **Settings is the last page.** It comes after the last published page and is reachable by swiping. It isn't part of the page order in Studio. Smart rotate ([ADR-026](ADR-026-smart-rotate.md)), idle return and the screen saver never land on it.
- **Optional PIN.** The Owner can set and reset a PIN for a display's settings page in Studio. Without a PIN the page opens directly. Unpair always needs a confirmation.
  - *Amended 22 December 2026 (HAK-556).* The PIN belongs to the household: the Owner sets it once in Studio's Settings, and every display asks for it, including ones added later. A display has no PIN of its own. Leaving the settings page locks it again.
- **Edge controls.** Tapping a thin zone at the left, right or bottom edge shows controls for 3 seconds. The side edges show chevrons for the previous and next page. The bottom shows a bar with page dots, Home and Settings. The controls also appear on keyboard or remote focus.
  - *Amended 18 December 2026 (HAK-414).* A tap never shows the controls, since a widget at the edge then lost its next tap to them. A swipe up from the bottom edge opens the bar, which closes on the next press elsewhere or after 4 seconds; a page change shows the page dots alone, which take no taps. Keyboard focus still opens it. Details are in the [Display Runtime design](../design/display-runtime.md).
- **Gesture arbitration.** Page swipes are suspended while a slider, stepper or scrolling list is being dragged. Edge controls still work.
- Proximity-triggered switching stays excluded.

## Alternatives

- **Settings behind the edge button only.** This keeps children out, but the page is harder to find. The optional PIN covers that need.
- **Always-visible edge controls.** These are clearer for new users, but they clutter every page.

## Consequences

- The page indicator appears in the bottom bar and while swiping, and stays hidden at rest.
- The PIN is stored hashed on the server, once for the household, with its length so the display can show how many digits to enter. It still works offline from the cached settings ([ADR-030](ADR-030-display-settings.md)).
- Update the Display Runtime design and the runtime frames in Haku Flows.

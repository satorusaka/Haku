# Context Engine: Smart rotate

Haku has no rules for people to write. The server runs **Smart rotate** ([ADR-026](../decisions/ADR-026-smart-rotate.md)): it derives signals from typed capability reports and shows each display the page that holds the matching widget while the signal lasts. Placing a Media or Calendar widget on a page is how that page opts in.

## Signals

| Signal | Starts | Ends |
| --- | --- | --- |
| Media playing | A `media.playback.v1` resource reports `playing` for 3 seconds | 30 seconds without `playing`. Pausing and resuming within that time is the same signal |
| Calendar event | A timed event in a `calendar.events.v1` report has started, 3 seconds after the server first sees it in progress | 10 minutes after the event starts, or when the event leaves the report |

All-day events never rotate a display. Media must be fresh: a stale or unavailable player is not playing. Calendar start times are absolute, so an older calendar report still says which event is starting.

## Choosing a page

For each display with the **Smart rotate** setting on, the server reads the active published revision. A signal applies to a display when a page binds a widget to the signal's resource with the signal's capability. When several pages do, the page where that widget has the largest footprint wins, then the earlier page in page order. Calendar events outrank media. Between signals of one kind, the newer one wins.

When the chosen signal ends, the display returns to the page it was on before the rotation: the page last chosen on it by hand, or Home when that page is gone. A rotation that follows another keeps the first one's return page. Publishing a new revision during a rotation keeps the page under a new navigation ID when the page still holds the widget.

## Manual navigation

The display reports each page chosen by hand with `POST /api/v1/runtime/navigation`. The server remembers it as the return page, ends any rotation, and stops every signal showing then from rotating that display again until it ends. A signal that starts later can rotate it.

## Setting

Each display has a **Smart rotate** switch, on by default, in Studio's display settings sheet and on the display's own settings page. Anyone who can edit the display can change it, and the change is audited as a display settings change.

## Runtime

Smart rotate runs in the serving process. Every second it reads the media and calendar reports the server already keeps for live widgets. Every 15 seconds, or after a publication, settings change or Space change, it reads the displays, revisions and bindings it may move. Rotations, signals and pages chosen by hand live in memory. A restart clears them, so displays return to their pages and rotate again once a signal holds for 3 seconds. Smart rotate never commands a device.

The display follows the [runtime navigation contract](../proposals/server-v1/realtime.md): the snapshot and a `navigation` frame carry the page, the return page, an expiry and the `signal` for the R11 label. Clearing the navigation prompts a `sync`. While a rotated page shows, the display's status pill reads **Smart rotate · Media playing** or **Smart rotate · Event starting**, and idle return to Home waits until the rotation ends. A media rotation expires after 12 hours as a backstop, and a calendar rotation when its 10 minutes end.

**Confirmed exclusion.** Proximity-triggered automatic page switching is outside Haku's design. See the [navigation decision](../decisions/ADR-004-page-navigation.md).

# ADR-026 · Smart rotate replaces Owner-defined Context rules

**Status** · Accepted by the project owner on 28 November 2026. **Superseded on format 3 servers** by per-display event reactions ([HAK-326](https://linear.app/haku-displays/issue/HAK-326), [SDK v3 covers](../sdk/widgets/covers.md)): the signals are now events and each display chooses Cover, Rotate or Off per kind. Supersedes the Context rule parts of [ADR-015](ADR-015-v1-household-authority.md) and requirement R6. Implementation in [HAK-105](https://linear.app/haku-displays/issue/HAK-105) and [HAK-101](https://linear.app/haku-displays/issue/HAK-101).

## Context

Server v1 stores Context rules that the Owner writes for one display each: a resource, a predicate, a target page, a priority and a hold time. Studio has no screens for writing them yet ([HAK-101](https://linear.app/haku-displays/issue/HAK-101)). The household cases that matter are few and predictable, such as showing the Media page while something plays or the Calendar page when an event starts. Writing rules for them is work most households would never do. The display already supports being navigated by the server for a while, returning afterwards, respecting manual swipes, and showing that a page was chosen for it (R11).

## Decision

- Haku has no user-defined Context rules. The server derives **signals** from typed capability events. The first signals are *media playing* (from `media.playback.v1`) and *calendar event starting* (from `calendar.events.v1`).
- When a signal starts, the server checks each display's active published revision for a page containing a widget bound to the signal's resource. If several pages qualify, it chooses the page where that widget has the largest footprint, then the earlier page. A display with no such widget does nothing, so placing a widget is how a page opts in.
- **End.** Media ends after 30 seconds without playing. A calendar signal lasts for the first 10 minutes of the event. When the signal ends, the display returns to the page it was on before the rotation, or to Home if that page no longer exists.
- **Manual navigation wins.** If someone navigates away during a rotation, that signal cannot rotate the display again until it ends. A different signal that starts later can.
- **Priority.** Calendar events outrank media. Between signals of the same kind, the newer one wins. A signal must hold for 3 seconds before it rotates a display.
- **One setting.** Each display has a **Smart rotate** switch, on by default. Any user who can edit the display can change it. There are no other settings.
- The runtime navigation contract and the R11 state are kept. R11 is relabelled with the signal, for example "Smart rotate · Media playing".
- Remove the Context rule definitions, versions, activations, routes and audit actions with a forward migration. This also removes their dependency on Space shares ([ADR-025](ADR-025-server-wide-resources.md)).
- Proximity-triggered switching stays excluded ([ADR-004](ADR-004-page-navigation.md)).

## Alternatives

- **Keep the rules and build their Studio editor.** This is flexible but means a whole authoring surface for a few cases, and every rule must reference specific resources and pages.
- **Rules with presets.** This is easier to start with, but it keeps the rule model, its storage and its edge cases.

## Consequences

- Smart rotate does nothing useful until media and calendar capabilities, their Home Assistant mapping, and Media and Calendar widgets exist. That work is planned with the widget renderer and Display Runtime.
- New signal kinds need a decision, which keeps behaviour predictable but means households cannot add their own.
- Update the [Context Engine](../architecture/context-engine.md), the server security and realtime specifications, the requirements, the OpenAPI and the operations guide during implementation. Verify that the right page is chosen, the timings, return, manual override, priority between signals, the per-display switch, display revisions published during a rotation, and upgrade with existing rules removed.

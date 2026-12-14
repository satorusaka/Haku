# ADR-023 · Display clock and text nodes in declarative widgets

**Status:** Accepted by the project owner on 28 November 2026. Proposed on 27 November with the built-in Clock, Date and Text widgets (HAK-96); implemented in #151. For widget format 3, widget time access is amended by [ADR-042](ADR-042-widget-sdk-v3.md).

## Context

Declarative widget packages ([ADR-016](ADR-016-v1-extensions.md)) render four node types: `stack`, `text`, `value` and `powerControl`. Every value they show comes from a setting or a bound resource. The [widget catalog](../design/widget-catalog.md) asks for a clock, a date tile and a text announcement first among the basics, and none of them has a resource to bind. The [presentation SDK](../sdk/presentation.md#validation-and-compatibility) lists "time updates" as an open question.

## Decision

Add two node types and one optional property to the version 1 widget package:

- `{ "type": "time", "hourCycle"?: "<setting>" }` shows the paired display's local time in hours and minutes. When `hourCycle` names a setting, that setting must default to `"h23"` or `"h12"`; without it the clock uses 24 hours. The display updates it on each minute boundary.
- `{ "type": "date", "style": "long" | "short" }` shows the display's local date: `long` is weekday, day and month (Sat 21 November), and `short` is weekday and day (SAT 21).
- `text` nodes accept `"variant": "title" | "body"`. A title is larger and wraps; a body wraps over several lines and is clamped to fit. Without a variant, text keeps today's single-line label style.

Time and date read the display device's clock and locale, never a resource, so they work offline and need no binding, permission or server round-trip. Studio previews use the browser's clock and tests fix it.

Server v1 seeds three built-in widgets with these nodes, as it seeds the Light: Clock (2×2, 4×2, 2×1) with a 24-hour/12-hour setting, Date (2×2, 2×1) and Text (2×2, 2×1, 4×2) with title and body settings. Like the Light, built-in `haku.*` widgets can't be retired, and each has a `label` setting that names the instance in Studio. Packages from extensions may use the same nodes.

## Alternatives

- **A time capability supplied by a server integration.** It would make clocks depend on Server v1 being reachable and on stale handling, and it couldn't follow the display's own clock when they drift. The display already has the time.
- **Expression bindings with date formatting** from the [presentation SDK](../sdk/presentation.md#bindings-and-expressions). They are broader and still open. These nodes cover the catalog's basics now and can later become sugar over expressions.
- **A free-form `format` string.** Locale-aware styles keep output readable in every language and avoid a format grammar in the contract.

## Consequences

- Existing packages stay valid. A Server v1 or Display Runtime older than this change rejects or ignores packages that use the new nodes, so extensions should require a server that ships them.
- The kiosk re-renders widgets with time nodes once a minute.
- The Light’s level meter followed in [ADR-024](ADR-024-light-level.md). Surface (Hardware or Glass) is a display-theme choice that should apply across widgets, not a Light setting.

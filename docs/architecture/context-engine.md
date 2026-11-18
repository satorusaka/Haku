# Context Engine

**Proposed model.** A trigger produces an event, conditions decide whether it applies, and an action performs a permitted display operation. For example, playback starting on a selected media resource could switch a display to its Media page. Playback ending could return the display to Home. The exact return policy remains open.

**Confirmed exclusion.** Proximity-triggered automatic page switching is outside Haku's design. See the [navigation decision](../decisions/ADR-004-page-navigation.md).

The first contract needs to define scope (installation, Space, or display), rule priority, simultaneous events, manual override, timing, debounce and cooldown, and whether a rule restores the previous page or uses Home. The [integration contract](integration-system.md) supplies typed events. The [display system](display-system.md) owns valid page targets and navigation.

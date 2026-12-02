# ADR-024 · Light brightness as an optional level on light.power.v1

**Status:** Accepted by the project owner on 28 November 2026 ("light brightness happens now"). Implemented with the Light level meter.

## Context

Haku Flows (E2, N9 and the display runtime frames) show the Light with its brightness, such as 64%, and a dotted level meter, plus a "Show level meter" setting. The only light capability, `light.power.v1`, reports `{ isOn }`. Home Assistant reports brightness as an attribute from 0 to 255 while a dimmable light is on. [ADR-023](ADR-023-display-clock-nodes.md) left the level meter open until a brightness reading existed.

## Decision

- A `light.power.v1` report may carry `level`, an integer from 0 to 100, beside `isOn`. Providers include it only when they know the brightness of a light that is on. Commands are unchanged: `setPower { isOn }` only. (Amended by [ADR-032](ADR-032-surface-controls-and-widget-finish.md) and HAK-99: `setLevel { level }` sets the brightness, Home Assistant `light.turn_on` with `brightness_pct`, and level 0 turns the light off.)
- Adapter observations and change events, runtime input states and the widget contract accept the field. A widget `value` node may read `level` from a `light.power.v1` input.
- The Home Assistant adapter converts `brightness` (0–255) to a level, rounded to the nearest whole percent.
- The built-in Light moves to release 1.1.0. It adds the `showLevelMeter` setting (default true). While the light is on with a known level, the reading shows the level, such as 64%, with a 12-step meter. When the light is off, the meter is dimmed. Compact 2 × 1 footprints hide the meter. Published revisions keep Light 1.0.0 until they are next published.

## Alternatives

- **A separate `light.level.v1` capability.** It would be cleaner for a future brightness control, but every Light would need a second input bound to the same resource. Studio would have to manage both bindings, and existing displays would need migration. Brightness arrives in the same provider state as power, so one report keeps them consistent.
- **Showing brightness without a contract change**, for example by scaling the reading in the adapter. That would lose the value for Context rules and other widgets.

## Consequences

- The capability's identifier stays `light.power.v1`, because its report only gains an optional field. Older displays and adapters ignore it. Older servers reject reports that include it, so adapters should send `level` only to servers that accept it.
- Setting brightness from a display is a later decision. It would need a new action and a write policy review ([ADR-018](ADR-018-integration-write-policy.md)).
- Surface (Hardware or Glass) remains a display-wide theme question, not a Light setting.

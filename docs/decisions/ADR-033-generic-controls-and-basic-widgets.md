# ADR-033 · Generic controls and basic widgets

**Status** · Accepted by the project owner on 1 December 2026 (clean-up pass, option "New generic capabilities"). Amends [ADR-031](ADR-031-widget-sdk-and-style-system.md) (standard capabilities, icon references) and [ADR-032](ADR-032-surface-controls-and-widget-finish.md) (the templates become built-in widgets). Retires the built-in Light widget.

## Context

The surface-control templates from ADR-032 (Switch, Icon switch, Slider, Stepper, Button, Mode, Readout) only reached the display through purpose-built widgets. Light was the only built-in control, and it was tied to `light.power.v1`. Home Assistant offers many more entities that switch, dim, set a number, run or choose: switches, fans, covers, numbers, buttons, scenes, scripts and selects. Each would have needed its own capability and widget.

## Decision

### Generic control capabilities

Five standard capabilities describe what a device can do, whatever it is:

| Capability | Report | Action | Home Assistant |
| --- | --- | --- | --- |
| `control.power.v1` | `isOn` | `setPower` | light, switch, input_boolean, fan; a cover that only opens and closes (open is on; see [Covers](#amendment--covers)) |
| `control.level.v1` | `level` 0 to 100, `isOn` | `setLevel`, `setPower` | a dimmable light (brightness), a fan with speeds (percentage), a cover with a position; a media player's volume, with mute as power (ADR-036) |
| `control.number.v1` | `value`, `min`, `max`, `step`, `unit` | `setValue` | number, input_number; a climate unit's target temperature (ADR-036) |
| `control.press.v1` | nothing | `press` | button, input_button, scene, script |
| `control.mode.v1` | `mode`, `modes` (up to 16) | `setMode` | select, input_select; a climate unit's mode, preset, fan mode and swings, a fan's preset ([ADR-036](ADR-036-device-parts-and-option-icons.md)) |

A resource reports every capability it supports, its primary one first. A light reports `light.power.v1`, `control.power.v1` and, when it dims, `control.level.v1`. Whether a light dims comes from Home Assistant's colour modes: a light whose only mode is `onoff` switches but doesn't dim. Integrations without colour modes dim when they report a brightness.

### Basic widgets

Each template becomes a built-in widget bound to one capability: Switch and Icon switch (`control.power.v1`), Slider (`control.level.v1`), Stepper (`control.number.v1`), Button (`control.press.v1`), Segmented Control (formerly Mode, `control.mode.v1`) and Readout (`sensor.number.v1`). A widget's label defaults to the bound resource's name. Studio keeps following the resource's name until the Editor types their own label.

### Pickable icons

An icon reference may name a string setting, `{ "setting": "icon" }`, as well as a Haku icon or an asset. The setting's default must be a Haku icon name. The renderer draws the icon the setting names, or the default when the name is unknown. Studio offers the Haku icon set for any setting an icon node refers to. Switch, Icon switch, Slider and Button use this.

### Retiring Light

Studio no longer offers Light once the basic widgets are installed. When the Editor opens, placed Lights become Sliders (when the light dims and is shown as a level: 1×2, 2×2, 4×1 or 4×2) or Switches (otherwise, shrinking to the nearest Switch size). The label and resource carry over, with a bulb icon. The change shows as unsaved until the Editor saves the draft. The Light definition stays seeded so published revisions keep rendering until they are republished.

## Consequences

- New Home Assistant entity types reach the display without new widgets.
- `light.power.v1` stays for existing extension widgets and published revisions; new widgets should use the control capabilities.
- Segmented Control shows the first eligible choices up to the [footprint limit](ADR-032-surface-controls-and-widget-finish.md#amendment-5-december-2026-segmented-layouts), including five on 4×1. The More drawer remains HAK-143.
- Readout binds to `sensor.number.v1` and Status binds to `sensor.state.v1`.

## Amendment · Home Assistant sensors

Accepted on 6 December 2026 in [HAK-168](https://linear.app/haku-displays/issue/HAK-168/show-home-assistant-sensors-and-binary-sensors-on-displays).

- **Readout 1.2.0** shows numeric sensors in Home Assistant's units. Its Decimals setting defaults to Auto, which uses the entity's display precision, then the integration's suggested precision, then the decimals in the reported value. An Editor can choose 0, 1 or 2 decimal places. Reports without precision metadata keep the one-decimal default. The 1×1 tile shows the value and unit. The 2×1 and 2×2 tiles also show the name and icon.
- **Status 1.0.0** shows binary sensors and text or enum sensors. Binary sensors use Home Assistant's English device-class wording, such as Open and Closed. Text and enum sensors display readable versions of their raw states. A binary sensor lights the surface when its state is on. At 1×1 a binary sensor uses an icon and exposes its state as the icon's accessible name. Text and enum sensors use compact text. Larger tiles show the name, icon and state.
- The adapter offers enabled, visible sensors with a registry entry. It excludes diagnostic and config sensors, with an exception for enabled, visible battery diagnostics. Date and timestamp sensors are excluded. Numeric reports coalesce per resource over two seconds and send the latest reading at the end of the interval. Binary and text state changes are delivered promptly. Existing resource types and their parts have priority at the 2,000-resource limit. Studio's integration details show the count of eligible sensors omitted at that limit.

Both widgets are read-only and use one input capability. Their name and icon default to the bound resource's suggestions in Studio. See the [SDK presentation contract](../sdk/presentation.md#capability-schemas) and [Home Assistant adapter](../proposals/server-v1/realtime.md#home-assistant-adapter).

## Amendment · Covers

Proposed on 6 December 2026 and accepted by the project owner on 7 December 2026. Plan: Haku DS "Catalog · Controls · HA proposal", directions B to E, approved by the project owner on 6 December 2026.

Covers mapped only to generic controls: `control.level.v1` with a position, else `control.power.v1` with open as on. There was no stop, no moving state and no device class, and a closing cover read as on until it closed. Covers now have a capability and widgets of their own.

| Capability | Reports | Actions |
| --- | --- | --- |
| `cover.position.v1` | `state` (open, closed, opening, closing), `position` 0 to 100 or null, `since` (when the state last changed), `deviceClass`, `supports` (`open`, `close`, `stop`, `position`) | `open`, `close`, `stop`, `setPosition` |

- A cover that stopped part way reports `open`, as Home Assistant does. Home Assistant's feature bits give `supports`: OPEN 1, CLOSE 2, SET_POSITION 4 and STOP 8. The adapter refuses an action the cover doesn't support. Tilt stays out for now. It will come to the More drawer as a level row.
- Covers report `cover.position.v1` first, then the generic controls they reported before. Sliders and Switches already placed on covers keep working. A cover with no supported action is not offered.
- Opening, closing, open and closed are change events, so Smart rotate can react to a garage door opening.
- Open and close confirm once the cover is on its way or there. A cover stopped part way reports open, so open confirms only when it is fully open. A position confirms once the cover moves toward it, since travel can outlast a command, or when it is within 5, since motors stop near a position and Home Assistant doesn't say how finely a cover can stop. Stop has no confirmation, so it is never skipped against a report that lags the cover. It settles on the provider's answer.
- While a command is in flight, the display doesn't lay the requested position over a cover's report as it does for other controls. A cover's position is where it physically is, so the report stands until the cover moves.

Three built-in widgets bind one `cover` input to `cover.position.v1`. Their name defaults to the bound resource's.

- **Blind 1.0.0** (2×2, 2×4) draws the blind as slats down to the closed amount. A drag or a tap moves a target line, and the slats follow the blind there as it reports its travel. While the blind moves, a Stop chip shows, and the state reads Opening or Closing. It needs a cover with a position.
- **Cover 1.0.0** (2×2, 4×1) has Up and Down. While the cover moves, the arrow for that direction becomes a lit Stop. The state reads "60% open", "Opening · 72%", "Open" or "Closed". It works with or without a position.
- **Garage door 1.0.0** (2×2, 4×1). At 2×2 a tap opens it when closed, closes it when open and stops it while it moves. While it moves, the chip becomes Stop inside a ring that shows the position, or turns when there is none. At 4×1 one button reads Open, Close or Stop. Open turns the tile amber with how long: "Open · 12 min". There is no confirmation before opening or closing (project owner, 6 December 2026).

Studio files the three under Controls. When a cover widget is bound to a cover that another one suits better, the inspector says which: Garage door for the `garage`, `gate` and `door` classes, Blind for `blind`, `shade`, `curtain` and `shutter` covers with a position, and Cover otherwise. Any of the three binds to any cover. The renderer additions are in the [ADR-032 amendment](ADR-032-surface-controls-and-widget-finish.md#amendment-6-december-2026-covers-and-the-attention-tone).

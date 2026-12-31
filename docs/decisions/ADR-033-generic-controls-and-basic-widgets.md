# ADR-033 · Generic controls and basic widgets

**Status** · Accepted by the project owner on 1 December 2026 (clean-up pass, option "New generic capabilities"). Amends [ADR-031](ADR-031-widget-sdk-and-style-system.md) (standard capabilities, icon references) and [ADR-032](ADR-032-surface-controls-and-widget-finish.md) (the templates become built-in widgets). Retires the built-in Light widget. For widget format 3, capability-name dispatch is replaced by registered action policy by [ADR-042](ADR-042-widget-sdk-v3.md).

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

An icon reference may name a string setting, `{ "setting": "icon" }`, as well as a Material Symbols name or an asset. The setting's default must be a Material Symbols name. The renderer draws the icon the setting names, or the default when the name is unknown. Studio offers the Haku icon set for any setting an icon node refers to. Switch, Icon switch, Slider and Button use this.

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
- The adapter offers enabled, visible sensors with a registry entry. It excludes diagnostic and config sensors, with an exception for enabled, visible battery diagnostics. Date and timestamp sensors are excluded. Numeric reports coalesce per resource over two seconds and send the latest reading at the end of the interval. Binary and text state changes are delivered promptly. Existing resource types and their parts have priority at the 10,000-resource limit (raised from 2,000 in HAK-561). Studio's integration details show the count of eligible sensors omitted at that limit.

Both widgets are read-only and use one input capability. Their name and icon default to the bound resource's suggestions in Studio. See the [SDK presentation contract](../sdk/presentation.md#capability-schemas) and [Home Assistant adapter](../proposals/server-v1/realtime.md#media-and-calendar-capabilities).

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

## Amendment · Lights and groups

**Status** · Proposed and accepted by the project owner on 7 December 2026. Plan approved by the project owner on 7 December 2026, with three decisions: a tap on a group switches the whole group, a tap on a partly-on group turns it all off as Home Assistant does, and the lit surface follows the light's warmth. Design reference: Haku DS "Catalog · Controls · HA proposal" and the Light More drawer on "Widget language v2 - reference".

Lights mapped only to `light.power.v1` and the generic controls, so a display couldn't set a light's warmth or effect, and a group read as one switch with nothing inside it.

| Capability | Reports | Actions |
| --- | --- | --- |
| `light.warmth.v1` | `isOn`, `kelvin` or null, `min`, `max` | `setWarmth` (`kelvin`) |
| `light.control.v1` | `isOn`, `level` 0 to 100, `warmth` (`kelvin` or null, `min`, `max`) or null, `effect` or null, `effects` (at most 16), `supports` (`level`, `warmth`, `effect`), `members` | `setPower`, `setLevel`, `setWarmth` (`kelvin`), `setEffect` (`effect`), `setMemberPower` |

- Home Assistant lights report `light.control.v1` first, then `light.power.v1` and the generic controls they reported before, so widgets already placed on lights keep working. Lights whose colour modes include `color_temp` also list `light.warmth.v1`, so the Warmth widget is offered only for lights that have a colour temperature (project owner, 7 December 2026).
- `warmth.kelvin` is null while the light is off or in a colour mode other than colour temperature. Studio and the display read that as "Colour". The range is the light's `min_color_temp_kelvin` to `max_color_temp_kelvin`, else 2,000 to 6,535 K. A light that doesn't dim reports 100 while on. Effects need the EFFECT feature bit and are the first 16 the light lists.
- `setLevel` 0 turns the light off. On a light that doesn't dim, any other level confirms once it is on. `setWarmth` is clamped to the light's range and confirms within 1.5% of that value. `setEffect` must name a listed effect.
- **Group members.** `control.power.v1`, `control.level.v1` and `light.control.v1` gain an optional `members` report (`total`, `on`, and up to 32 `items` with `key`, `label` and `isOn`) and a `setMemberPower` action (`member`, `isOn`). Light, switch and fan groups, and old-style `group.*` entities whose state is on or off, report it. `total` and `on` count the members Haku knows that can switch and are available. A member's change re-reports its groups. `setMemberPower` switches that member through its own service; it is declined for an entity that isn't a member of this group. It confirms when the member's item reports the state.
- Old-style groups get `control.power.v1` and switch through `homeassistant.turn_on` and `turn_off`.

Two new built-in widgets bind one `light` input to `light.control.v1`. Their name defaults to the bound resource's.

- **Light 1.0.0** (1×1, 2×1, 2×2, 4×1, 4×2). It reinstates a Light widget on the new capability, which the original ADR retired with `light.power.v1`. 1×1 and 2×1 are switches; 2×2, 4×1 and 4×2 are level sliders that tap to switch. The state reads "64% · 3,000 K", "Colour", or "Off". The lit surface takes the light's warmth. Its More drawer has Power, Brightness, Warmth (on the warmth gradient, limited to the light's range), Effect, and the group's Lights.
- **Warmth 1.0.0** (2×1, 4×1) binds `light.warmth.v1`: a slider on the warmth gradient, limited to the light's range, reading "3,000 K", "Colour" or "Off".
- **Groups.** Switch, Icon switch and Slider 1.2.0, and Light, show a group's members in the More drawer, each with its own power toggle. A tap on the tile switches the whole group; a tap on a partly-on group turns it all off. Switch, Icon switch and Light read "2 of 4 on" while a group is partly on, and draw the tile half lit.

**Command pacing** (the project owner asked on 7 December 2026 that every control pace its commands by default). It holds for every capability, not just lights and covers:

- On the display, each control has one command in flight; a value asked for meanwhile waits and only the latest goes next. A group's members each have their own lane, so switching several at once keeps every one. Light sliders send while dragging at most every 500 ms; other sliders send on release; steppers wait 500 ms after the last press. A refusal for load reads Busy.
- On the server, a device runs one command at a time. One more per action waits (per member for `setMemberPower`), and a newer one for the same action replaces it, so two widgets or two displays on one light never pile up. Before this, a second command to a busy device was refused (429), so a Stop pressed while a cover started to move, or Warmth changed while Brightness was settling, read Rejected. A newer command also ends the running one's wait for its effect once Home Assistant has accepted it, and the next starts as soon as the device is free. A display can still send 60 commands a minute, and the server holds 32 waiting.

Studio files Light and Warmth under Lights. When a Switch, Icon switch or Slider is bound to a light that reports `light.control.v1`, the inspector suggests Light. The renderer additions are in the [ADR-032 amendment](ADR-032-surface-controls-and-widget-finish.md#amendment-7-december-2026-warmth) and the drawer rows in the [ADR-039 amendment](ADR-039-more-drawer-system-drawn-rows.md#amendment-7-december-2026-level-and-toggles-rows).

## Amendment · Fans

**Status** · Proposed on 8 December 2026, for the project owner to accept. Plan approved by the project owner on 8 December 2026 (part 2 of the Home Assistant round-out). Design reference: Haku DS "Catalog · Controls · HA proposal" and the Fan More drawer on "Widget language v2 - reference".

Fans mapped only to `control.power.v1`, `control.level.v1` (with a speed) and a preset part, so a display couldn't set oscillation or direction, and no widget showed a fan's speed and preset together.

| Capability | Reports | Actions |
| --- | --- | --- |
| `fan.control.v1` | `isOn`, `speed` 0 to 100 or null, `speedStep`, `preset` or null, `presets` (at most 16), `oscillating` or null, `direction` (`forward`, `reverse`) or null, `directions`, `supports` (`speed`, `preset`, `oscillate`, `direction`), `members` | `setPower`, `setSpeed` (`speed`), `setPreset` (`preset`), `setOscillating` (`oscillating`), `setDirection` (`direction`), `setMemberPower` |

- Home Assistant fans report `fan.control.v1` first, then the generic controls they reported before, so widgets already placed on fans keep working. Fans with OSCILLATE (2) or DIRECTION (4) also offer Oscillate (`control.power.v1`) and Direction (`control.mode.v1`) parts beside the preset part ([ADR-036](ADR-036-device-parts-and-option-icons.md)), so the basic widgets can bind them.
- `speed` is 0 while off. A fan without SET_SPEED (1) reads 100 while on, as a light that doesn't dim does, and any speed above 0 turns it on. `speedStep` is the fan's `percentage_step` (33.33 for a three-speed fan), else 1. A preset needs PRESET_MODE (8) and at least one listed preset.
- Actions call `fan.turn_on`, `turn_off`, `set_percentage`, `set_preset_mode`, `oscillate` and `set_direction`; one the fan doesn't support is declined. `setSpeed` 0 turns it off. A speed confirms within one `speedStep`, because Home Assistant rounds a percentage to the fan's nearest speed. The rest confirm through the reported field. Fan groups report `members` as light groups do.

**Fan 1.0.0** (1×1, 2×1, 2×2, 4×1) binds one `fan` input to `fan.control.v1`. 1×1 and 2×1 are switches; 2×2 and 4×1 are speed sliders that tap to switch. The state reads "50% · Sleep", the preset (or "On") for a fan without speeds, "2 of 4 on" for a group partly on, or "Off". The glyph turns slowly while the fan is on (a new icon `spin` option, still in low power and under reduced motion). Its More drawer has Power, Speed, Oscillate (the drawer switch), Preset, Direction (Forward or Reverse), and a group's Fans. Studio files Fan under Controls, and suggests it when a Switch, Icon switch or Slider is bound to a fan that reports `fan.control.v1`.

## Amendment · Combined calendars and the agenda

**Status** · Proposed on 8 December 2026, for the project owner to accept. Plan approved by the project owner on 8 December 2026 (part 3 of the Home Assistant round-out), with the instruction that calendar, weather and to-do widgets stay integration-agnostic. Revised on 11 December 2026: the project owner replaced calendar sets with multi-resource inputs (plan "multi-resource widgets", approved 11 December 2026). Design reference: Haku DS "Catalog · Calendar · HA proposal".

- **Merging is the server's, not an adapter's.** A widget input may declare `multiple: { max, mode: 'combine' }` (max 2–8). The Owner then binds up to `max` resources to it, in order, and the binding is stored as a list of resource IDs. Only capabilities with a combine rule allow it (`v2CombinableCapabilities`, today `calendar.events.v1`), and such an input has no controls. The server reads each resource and combines the reports into one report of the same capability (`v1CombineInputs`, shared with Studio's preview), so the layouts read a single report and the snapshot is sized like one resource's. For calendars the combined report keeps events not yet over, earliest first, at most 40; each event is named by its calendar and numbered by its place in the widget's list (`calendarIndex`), and `calendars` lists the calendars' names. It is fresh only while every calendar is; otherwise it shows what it has, marked stale. Published bindings carry a `position` (0–7) per resource.
- **Calendar sets are retired.** They were the first version of this amendment: Owner-made sets served by a built-in `calendar-sets` connection. Migration 0085 binds each widget that showed a set to the set's calendars, in drafts and published revisions, retires the connection and drops the sets.
- **Per-resource inputs (designed, not built).** A later `mode: 'each'` gives the widget one report per resource, in order, for widgets such as a button grid whose tiles each target their own resource. Its commands would name the binding's position; the `position` column on published bindings and commands is there for it.
- **Contract.** `calendar.events.v1` allows 40 events in the next 7 days (was 20 in 24 hours), an optional `calendarIndex` (0–7) per event and an optional `calendars` list. Home Assistant lists 7 days and caps at 40; it does no merging.
- **Calendar 2.2.0.** The 4×4 is an agenda under day headings (Today, Tomorrow, then "Thu 10 Dec"), each row a dot in its calendar's series colour, the title over its time and the calendar's name at the right. New setting: **Days** (1, 3 or 7; default 1). **Calendar 2.3.0** binds up to 8 calendars directly (Studio shows them as an ordered list, whose order picks the colours) and drops 2.2.0's **Calendars** setting, which hid calendars by name. Smaller sizes show the next event, with its day when it isn't today; the 4×2 countdown shows only for today's events.
- **Presentation.** A `repeat` gains `groupBy` (a heading before each run of equal values), `format` gains `day` and `dayOffset`, and colours gain `{ series }`, six theme accents ([presentation](../sdk/presentation.md)).

## Amendment · Forecast

**Status** · Proposed on 8 December 2026 and accepted by the project owner on 11 December 2026. Plan approved by the project owner on 8 December 2026 (part 4 of the Home Assistant round-out, Forecast as its own widget). Design reference: Haku DS "Catalog · Weather · HA proposal".

- **Contract.** `weather.forecast.v1` gains an optional `daily`: today and up to 6 days after, earliest first, each `{ time, condition, high, low, precipitation }`, `time` falling within its day. Any weather source can fill it; Home Assistant takes it from the daily forecast it already fetched for today's high and low.
- **Forecast (`haku.forecast` 1.0.0).** 4×2: five days in a well, as Weather draws its hours, each the day ("Today", then the weekday), glyph, high, a vertical bar from low to high and the low. 4×4: seven rows of the day, chance of rain, glyph, low, a bar from low to high across the week's span, and high; the halves of each row take equal shares so the bars line up. Tinted by the condition now, like Weather. Without a daily forecast it says "No daily forecast".
- **Presentation.** `bar` gains `from`, `min` and `max` (a span on a scale); expressions gain `min` and `max` over a list and the `weekday` format ([presentation](../sdk/presentation.md)).


## Amendment · Weather widgets

**Status** · Proposed on 12 December 2026 and accepted by the project owner on 12 December 2026. Layouts approved by the project owner on 12 December 2026 after sixteen rounds of mocks drawn by the real renderer (after the Apple weather widgets' structure, in Haku's finish); plan approved the same day, including the widget names, the placement moves and ten days of forecast.

- **Four widgets.** Weather (`haku.weather` 2.0.0) is the weather now: 2×1 temperature and high and low, 4×1 everything on one line, 2×2 the place, temperature, condition and when rain is next likely. Hourly forecast (`haku.hourly` 1.0.0): 2×2 four hours, 4×2 a header over six hour columns, 2×4 now and six hours. Daily forecast (`haku.daily` 1.0.0): 2×2 four days, 4×2 five day columns, 2×4 now and six days, 6×3 a header over eight day columns with the chance of rain. Forecast (`haku.forecast` 2.0.0) is now, the hours and the days in one tile: 4×4 four days, 4×6 eight days spread down the tile, each day with a bar from its low to its high on the scale of the days shown. This replaces the Forecast amendment's 4×2 well and Weather's 4×2 well. All four are tinted by the condition now and built on the `templates` WeatherNow, HourlyForecast, DailyForecast and Forecast.
- **Shared rules.** Glyphs are filled: regular in headers, medium in lists. Day lists show the days ahead, never today. Vertical hour lists read 08:00 on a 24-hour clock and 8 AM on a 12-hour one, right-aligned in their slot so AM and PM line up, with the glyph beside the time; horizontal hour rows read the bare hour (08). "Rain at" reads 1 PM, or 13:00. Every number has tabular digits and one-digit numbers are padded to two, so columns line up on the last digit. Horizontal lists run flush with the content edges. Without days ahead, Daily and Forecast say "No daily forecast"; without hours, Hourly says "No hourly forecast" and Forecast leaves the hours out.
- **Placed widgets.** Weather 4×2 becomes the Hourly forecast and Forecast 4×2 the Daily forecast (its 4×4 placements in another orientation shrink to 4×2), in drafts, published revisions and their pinned versions (migration 0087). Weather 2×2 and Forecast 4×4 keep their widget.
- **Contract.** `weather.forecast.v1`'s `daily` carries today and up to 9 days after (was 6), so the eight-day lists fill without today; Home Assistant keeps up to ten days.
- **Presentation.** `repeat` gains `justify`; `icon` gains `size: "medium"` (three quarters of the standard size); `text` gains `tabular`; `format` gains the `hourOfDay` style and `pad: 2` for `number` and `hourOfDay`, drawn as a hidden digit because Geist has no figure space; `min` and `max` gain `where` and `limit` ([presentation](../sdk/presentation.md)).

## Amendment · Weather widgets, one heading

**Status** · Accepted by the project owner on 31 December 2026, after rounds of mocks drawn by the real renderer (HAK-837). Replaces the layouts and names of the amendment above; its rules on days ahead, hour formats and empty lists stay.

- **Five widgets, one family.** Now (`haku.weather`, renamed), Today (`haku.weather-today`, new), Hourly forecast, Daily forecast and Forecast. Every tile opens with the same heading: the condition's glyph (28) and the temperature (24, medium, proportional digits), and at the end the place over the condition in words, or the high over the low on 2-wide tiles.
- **Even edges.** 14 pixels to the ink on every edge, more on one-row tiles for their round ends. Horizontal lists run from one content edge to the other, and rows run down to the foot. Daily's 3-tall sizes went.
- **Today** is the whole day's temperature as a curve over one lighter tone, with the high and low at their points, a line and a dot at now, and the past faint. The hours stand on the lighter tone, each under its moment.
- **Contract.** `weather.forecast.v1` gains an optional `today`: every hour from local midnight to the midnight that ends the day (at most 26). Open-Meteo reports it. Home Assistant only forecasts from now, so there Today draws `hourly`.
- **Credit.** `credit`, such as Open-Meteo's, stands beside the place in the wide heading. 2-wide tiles have no room for it; the source is named in Studio and on the wider tiles.
- **Charts** gain `plot.now`, `nowDot` and `past` on a line, `room` on a value scale, and `unit` and `digits` on a label ([charts](../sdk/widgets/charts.md)).

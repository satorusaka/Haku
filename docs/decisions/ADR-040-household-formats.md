# ADR-040 · Household time zone, formats and units

**Status** · Proposed on 12 December 2026. Amends the household location of [ADR-027](ADR-027-display-appearance.md), the display settings of [ADR-030](ADR-030-display-settings.md) and Clock's hour cycle from [ADR-023](ADR-023-display-clock-nodes.md). Plan: `plans/2026-12-12-household-formats.md` in the project files, approved by the project owner on 12 December 2026.

## Context

Every time and date a widget writes used the display browser's language and the device's time zone, because no host passed a locale to the renderer. A kiosk left on US English showed "8 PM" on an otherwise 24-hour household, and Studio's previews could differ from the display. Only Clock had its own 24/12-hour setting. Temperatures arrived in whatever unit Home Assistant used and Haku never converted them. The household time zone existed only as part of the household location.

## Decision

### One set of settings for the household

The household record gains `formats`: `locale` (a BCP 47 tag, or null for each display's browser language), `hourCycle` (`auto`, `h23`, `h12`) and `units` (`auto`, `metric`, `imperial`). Every default keeps the earlier behaviour. The time zone can be set without a location (`PUT /api/v1/household/time-zone`); setting a location sets it too, and clearing the location keeps it. Only the Owner changes them, from a new **Settings** page in Studio (Administration › Settings, `/settings`), which also holds the location. Account settings keeps only personal settings. There is no per-display override.

Displays receive the household's time zone and formats with their runtime settings (`household`), so a change reaches them over the settings stream without publishing, and they keep them offline. Settings cached before this change have no `household`, and such a display keeps its own language and zone.

### Rendering

`WidgetV2` takes `formats` (`locale`, `hourCycle`, `timeZone`). The renderer folds the hour cycle into the language as a Unicode extension (`en-SG-u-hc-h23`), so every `Intl` format follows it, and formats every date and time in the household's time zone. Day boundaries (`day`, `dayOffset`) count calendar days there too. The Display Runtime, its screen saver and settings page, and Studio's editor, catalog and Overview previews pass the household's formats.

### Clock

The `hourCycle` setting kind gains `auto`, and a `time` node with `auto` or no hour cycle shows the household's: the chosen Time format, else the Region's clock, else 24-hour. Clock 3.3.0 defaults to `auto` (shown as "Household" in the inspector). Migration 0088 moves Clocks on the old default (`h23`) to `auto` in drafts, published revisions and screen savers, keeps `h12`, and pins published Clocks to 3.3.0.

### Week start

Added 16 December 2026 (HAK-303). `formats.weekStart` (`auto`, `monday`, `sunday`, `saturday`; migration 0098) is the first day of the week for calendars, week lists and dates, shown as **Week starts on** in Settings › Formats. `firstWeekday(weekStart, locale)` in `@haku/contracts` turns it into 0 = Sunday … 6 = Saturday; Automatic follows the language's region from a fixed CLDR table, so displays in different browsers agree, and Monday when there is no region. v3 hosts pass the result as `env.firstWeekday` (`displayFirstWeekday` in the renderer resolves it for a display); the server measures v3 widgets with it. ISO week numbers stay ISO.

### Defaults

Added 20 December 2026 (HAK-472; plan: doc 00 in the Household Defaults Linear project). The household keeps the sources widgets follow: an ordered list of calendars with no limit, **Add new calendars** (on by default), a holidays calendar, a weather source and a media player (`GET`/`PUT /api/v1/household/defaults`, Owner only to change; migration 0110). A null weather source or media player is Automatic: the first usable one in picker order. The holidays calendar is never also in the list. While Add new calendars is on, a calendar a connection adds joins the end of the list; a retired resource leaves every default it was in, and a calendar that comes back joins like a new one (HAK-550, migration 0123). A disabled calendar stays in the list and is left out of `resolved` until it is enabled again. The document also lists `sources`: every current resource each default can pick from, switched-off ones included.

A widget input of one of these capabilities binds `"household"` (HAK-473): new widgets start that way, and the inspector offers **Household** or **Choose**. Publish keeps the marker in the revision and binds what the defaults stand for then (calendars, then the holidays calendar; an input that takes one resource gets the first). When the defaults or the resources behind them change, displays whose widgets follow the household publish again. Calendar inputs have no limit any more; `multiple.max` is optional. Studio edits the defaults in Settings › Defaults, with the calendar list on its own page (HAK-474), and the household extension update rule moved from Extensions › Updates to Settings › Extensions.

Changed 30 December 2026 (HAK-824, migration 0144). **Add new calendars** is gone: every new calendar starts on. The Owner switches each calendar on or off in Settings › Calendars, and one switched off stays off when it goes away and comes back (`household_calendars_off`). The list has no order to set any more, as widgets sort events by time; a calendar switched on joins the end. The holidays calendar is chosen on the same page, which also connects calendars.

Every other input of a new widget starts with the resource its extension marks as the default (`default: true` in the module's catalog, for capabilities the extension defines; migration 0136), else the only one that matches, else nothing (HAK-665). Studio saves it as an ordinary binding when the widget is added, so a resource that appears later changes no placed widget. Two marked resources, such as two connections to one service, leave the choice open.

### Units

With Metric or Imperial, the server converts temperatures between °C and °F when it projects reports for displays, the Overview and Studio's previews: `weather.forecast.v1`, `climate.control.v1`, and `sensor.number.v1` and `control.number.v1` reports whose unit is °C or °F. A settable range becomes whole °F or half °C inside the device's range. A command's target is converted back to the device's unit and step before dispatch, so confirmation compares like with like. Automatic converts nothing. Imperial is US customary, as in Home Assistant; wind, rain and distance follow when Haku first shows them.

## Alternatives

- **Per-display formats.** Rejected for now: a household reads one language and one clock. An override can be added later as a display setting that defaults to the household.
- **Converting units in the renderer.** Rejected: the climate stepper's range, the optimistic value and the command would each need converting on every display, and Studio would need the same code.
- **Keeping the device time zone.** Rejected: a kiosk whose system clock is on UTC wrote the wrong day and hour.

## Consequences

- Clocks that were on 24-hour only because it was the default follow the household. On a household with no Region or Time format they stay 24-hour.
- Times on a display can differ from the device's own clock when the device is set to another zone. That is the intent.
- Adding a unit-bearing capability means adding it to the server's conversion (`runtime/units.ts`).

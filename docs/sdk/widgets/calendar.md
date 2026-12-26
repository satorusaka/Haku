# Calendar views

Status: Milestone 4 of the Haku Widget Framework ([doc 25](https://linear.app/haku-displays/document/25-milestone-4-calendar-and-adaptive-content-implementation-plan-760a3cc44377)). Development lab only.

Calendar widgets read `calendar.range.v1`. A widget declares which dates it shows, and the report says which of those dates it can answer for. That is what lets a month grid tell a day with no events from a day it has no data for, and give exact "+N" counts.

## Range input

```ts
const calendar = calendarInput('calendar', { span: 'month', maxItems: 80 }, { multiple: { max: 8 } })
```

A calendar input is optional unless the widget passes `required: true` (HAK-353; Jimmy, 17 December 2026: requiring a resource is opt-in). Unbound, the host hands the widget an empty report covering its dates (`emptyCalendarRange`), so a month grid draws its dates and today, day columns their days, and a list its empty state, never a loading or unavailable look. Studio shows no "needs setup" for it, and publishing doesn't ask for one.

`multiple: { max }` lets the Owner bind several calendars, from any integrations, in order (v2's combined Calendar). The input declaration is:

```ts
{ capability: 'calendar.range.v1', optional?: true, multiple?: { max: number }, range: { span, maxItems } }
```

The binding holds the ordered list of resource IDs (a single ID when only one is bound). The host reads them as one report (`mergeCalendarRanges`): `calendars` lists one entry per bound calendar in binding order, named by its resource's label (a holiday calendar when everything it reported is) and in its resource's colour, and each event's `calendarIndex` is its calendar's place. Events are sorted as in any report; one event two calendars share shows once, as the first calendar's, and two different events with one ID keep both (the later is renamed). A day is covered only when every calendar covers it, so a calendar that can't be read leaves the days unknown rather than empty; `truncated` is set when any calendar was cut short or the events together pass `maxItems`, keeping the earliest. Only `calendar.range.v1` combines; any other capability with `multiple` reads as a list ([list inputs](list-inputs.md)). A combined input that layouts send commands to, or a cover's input, fails with `MULTIPLE_INPUT`, and complications take one resource (`COMPLICATION_INPUT`).

Extensions that report only `calendar.events.v1` (a list of upcoming events) also offer `calendar.range.v1`: the server answers a range read from the latest events report (`calendar-events-range.ts`; Jimmy, 20 December 2026). Coverage runs from today, or the range start if later, to the range end; a report holding its full 40 events covers only up to its last event's day and is marked `truncated`. With no report yet the read fails with `CALENDAR_UNAVAILABLE`. Built-in Home Assistant calendars read ranges directly.

## Calendar colours

Each calendar has one colour, set once per calendar in Studio (HAK-371; Jimmy, 17 December 2026: "Once per calendar, in Studio"), so the same calendar looks the same in every widget, whatever its place in a widget's list. Colours come from a fixed palette, `calendarColors`: `amber`, `blue`, `red`, `green`, `purple`, `teal`, `pink` and `grey`, the renderer's categorical paints, drawn for the tile's light or dark appearance. Categorical paints turn into the key colour in tinted appearance, but a calendar's colour tells its events apart, so the calendar widgets keep it there too (HAK-439; Jimmy, 18 December 2026: calendar events only for now).

- **Report.** Each entry of `calendars` carries `color`; the host fills in each event's `color` from its calendar (`paintCalendarRange`), so a layout paints with `tone(item.color)`, `strip(item.color)`. `checkCalendarRange` refuses a colour off the palette (`CALENDAR_COLOR`) and gives a calendar without one the palette's next. `calendarIndex` stays, for the calendar's place (a holiday calendar is looked up by it).
- **Which colour.** The Owner's choice on the calendar's resource, else the provider's own colour mapped to the nearest palette entry (`nearestCalendarColor`, for extensions that send `color: '#rrggbb'` on a resource), else an automatic one: when a resource first offers calendar ranges the server gives it the colour fewest live calendars have, ties in palette order, and it keeps it. `mergeCalendarRanges` takes each calendar's colour from its source, and the server applies the resources' colours on every range read, after the five-minute cache.
- **Studio.** The Owner sets it from the calendar's swatch on the integration's Resources, or from the swatch on a calendar chip in the widget inspector; both set the same colour (`PUT /api/v1/integrations/:integrationId/resources/:resourceId/color`, `null` for automatic). Editors see the colours.
- **Tinted.** `tone(item.color, { tinted: 'keep' })` and `strip(item.color, { tinted: 'keep' })` keep the paint in tinted appearance instead of the key colour; everything else on the tile still follows the tint. Without it, a paint follows the tint, as Deadlines' list places do.
- **Validation.** `tone` and `strip` take a slot (an integer 0–7), a calendar colour by name, or a string field whose values are calendar colours (such as a calendar event's `color`); any other string is `FIELD_TYPE`.

| Span | Dates |
| -- | -- |
| `upcoming` | Today and the next 30 days |
| `days3` | Today and the next two days |
| `week` | The week containing today, from the household's first weekday |
| `month` | The month grid around today, including adjacent-month days |
| `twoMonths` | This month's grid and next month's |

The report carries `range` and `coverage` as half-open civil dates, `truncated` when the provider hit `maxItems`, `calendars` (a calendar may be marked `holiday`) and `events` with a stable `id`. All-day events use civil dates with an exclusive end. Timed events use RFC 3339 instants with an offset. The host checks every report with `checkCalendarRange` and treats one that would need guessing as unavailable.

## Views

- `fitList` over `calendar.events` works as before. With a range input its remainder is exact only when the span from today is covered and not truncated.
- `monthGrid(events, { month, chip, slots })` draws a month. The host draws the dates: today, weekends, holidays and adjacent days. `chip` draws each event segment in a lane. When a day needs more lanes than fit, its last slot shows "+N". It draws only the weeks the month needs (four to six rows); `rows: 'six'` keeps six rows every month. The `month` and `twoMonths` spans still request six weeks, so either grid has its data.
- `minical(events, { month })` draws a compact month with a mark under days that have events.
- `dayColumns(events, 3, { item, chip, empty })` and `weekColumns(events, { chip })` draw day columns. With an `item`, all-day and multi-day events are chips in lanes and timed events are items. Without one, every event is a chip.
- `timeline(source, { start, end, item, … })` draws any list whose items have a start and an end against the hours (HAK-708), such as events, recordings or bookings. The host places each item by its time and length, draws a line at every mark and at now, and shades what has passed; items that overlap share the width in lanes. `item` draws one in a block at least `tall` units high and `brief` one in a lower block; no block is lower than `least`. The widget draws the labels: `mark` for a mark's time and `now` beside the line for now, and a mark's label makes way for now's. `hours` covers today, 8 to 21 at least, and widens for an item outside them that isn't over; `around: { before, after }` covers those minutes around now and moves with it. Marks are `every` 60 minutes unless you say otherwise, at most 48 (`TIMELINE_MARKS`). Leave out all-day events with `filter`: a timeline would draw them from midnight. [Day timeline](../../../examples/widgets/day-timeline.ts) uses it.
- `month` is an offset from today's month, or a reference to a setting. `choiceSetting('Show', 0, [...])` gives a Studio choice.

Dates, lanes and counts come from one shared planner in `@haku/contracts/widgets` (`monthGrid`, `packLanes`, `rowCells`, `planDayTimeline`), so Studio, Display and validation agree. Days are civil and never computed by adding 24 hours. A multi-day event keeps its lane across a week edge when it can. Lanes follow doc 14: continuations first, then start, longer duration and ID.

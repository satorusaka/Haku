# Calendar views

Status: Milestone 4 of the Haku Widget Framework ([doc 25](https://linear.app/haku-displays/document/25-milestone-4-calendar-and-adaptive-content-implementation-plan-760a3cc44377)). Development lab only.

Calendar widgets read `calendar.range.v1`. A widget declares which dates it shows, and the report says which of those dates it can answer for. That is what lets a month grid tell a day with no events from a day it has no data for, and give exact "+N" counts.

## Range input

```ts
const calendar = calendarInput('calendar', { span: 'month', maxItems: 80 })
```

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
- `month` is an offset from today's month, or a reference to a setting. `choiceSetting('Show', 0, [...])` gives a Studio choice.

Dates, lanes and counts come from one shared planner in `@haku/contracts/v3` (`monthGrid`, `packLanes`, `rowCells`), so Studio, Display and validation agree. Days are civil and never computed by adding 24 hours. A multi-day event keeps its lane across a week edge when it can. Lanes follow doc 14: continuations first, then start, longer duration and ID.

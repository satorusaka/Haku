---
title: Time, weather and calendars
description: The household's clock, sunrise and sunset, forecasts and events.
---

Haku knows the household's time zone, language, 12 or 24-hour clock and first day of the week. A widget reads them from `clock` and never has to ask.

## Clock

```ts example="clock" sizes="2x2 4x2"
import { caption, clock, modify, overlay, scaleToFill, stack, text, when, widget } from 'haku-sdk/widgets'

const amPm = when(text(clock.dayPeriod, 'label', { size: 8 }), { field: clock.h12, equals: true })
const time = modify(text(clock.shortTime, 'body', { size: 24, weight: 'thin', trim: 'cap' }), overlay(amPm, 'trailingTop', 2), scaleToFill())

export default widget('demo.clock', '1.0.0', 'Clock', [], {
  '2x2..4x2': stack({ axis: 'vertical', align: 'stretch', gap: 10, fill: true },
    stack({ axis: 'horizontal', justify: 'between' }, caption(clock.weekdayLong), caption(clock.day)),
    time),
})
```

| Field | Shows |
| --- | --- |
| `shortTime`, `hours`, `minutes` | 10:09, 10 and 09 |
| `h12`, `dayPeriod` | Whether the household has a 12-hour clock, and am or pm |
| `weekday`, `weekdayLong`, `day`, `monthShort`, `monthLong`, `year` | The date |
| `weekNumber`, `dayOfYear` | 50 and 346 |
| `words`, `dateWords` | The time or date in words |
| `hour`, `minuteOfDay`, `hourAngle`, `minuteAngle` | Numbers, for conditions and drawings |
| `week` | This week's seven days, for a list. `clockWeekDay(0)` is its first day |

## Sun

`sun.nextRising` and `sun.nextSetting` are instants, so show them with `value(sun.nextSetting, { format: 'time' })`. `sun.untilNext` is the wait in words, and `sun.daylight` is true by day. They need the household's location, which the Owner may not have set, so add a `fallback`.

## Weather

Any weather service reports `weather.forecast.v1`. `weatherCondition` picks the icon, and `weatherTint` colours the tile.

```ts example="weather" sizes="2x2"
import { icon, input, stack, value, weatherCondition, weatherTint, widget } from 'haku-sdk/widgets'

const weather = input('weather', 'weather.forecast.v1')
const degrees = { digits: 0, unit: '°', unitStyle: 'compact', fallback: '—' } as const

export default widget('demo.weather', '1.0.0', 'Weather', [weather], {
  '2x2': weatherTint(stack({ axis: 'vertical', align: 'start', justify: 'between', fill: true },
    icon(weatherCondition(weather.field('condition')), undefined, 32),
    stack({ axis: 'vertical', align: 'start', gap: 2 },
      value(weather.field('temperature'), { ...degrees, scale: 'l' }),
      stack({ axis: 'horizontal', align: 'baseline', gap: 6 },
        value(weather.field('high'), degrees), value(weather.field('low'), { ...degrees, level: 'secondary' })))),
  weather.field('condition')),
})
```

`hourly` and `daily` are lists: see [Lists](lists.md#columns).

## Calendars

`calendarInput` asks for the dates the widget shows. It works without a calendar too, and then draws the dates alone.

```ts example="calendar" sizes="4x4"
import { background, calendarInput, clip, modify, monthGrid, padding, text, tone, widget } from 'haku-sdk/widgets'

const calendar = calendarInput('calendar', { span: 'month', maxItems: 80 }, { multiple: { max: 8 } })

export default widget('demo.month', '1.0.0', 'Month', [calendar], {
  '4x4': { padding: 'tight', root: monthGrid(calendar.events, {
    slots: 2,
    chip: item => modify({ ...text(item.title, 'body', { size: 9, lines: 1 }), accent: true },
      padding({ horizontal: 3, vertical: 1 }), background('accentWash'), clip(3), tone(item.color, { tinted: 'keep' })),
  }) },
})
```

| `span` | Dates |
| --- | --- |
| `upcoming` | Today and the next 30 days |
| `days3` | Today and the next two |
| `week` | This week |
| `month`, `twoMonths` | The month's grid, and the next one |

`minical` is a small month with a mark under busy days. `dayColumns(events, 3, …)` and `weekColumns(events, …)` draw days side by side. A [timeline](#timelines) draws events against the hours. For an agenda, use `fitList` over `calendar.events`: with `end` and `sortBy`, its rows know [what is on now and next](lists.md#now-and-next).

### Timelines

`timeline` draws any list whose items have a start and an end against the hours, with a line for now. Items that overlap sit side by side.

```ts example="timeline" sizes="4x4"
import { background, calendarInput, clock, modify, padding, paint, text, timeline, value, widget } from 'haku-sdk/widgets'

const calendar = calendarInput('calendar', { span: 'upcoming', maxItems: 40 })

export default widget('demo.timeline', '1.0.0', 'Timeline', [calendar], {
  '4x4': timeline(calendar.events, {
    start: item => item.start,
    end: item => item.end,
    filter: item => [{ field: item.allDay, equals: false }],
    around: { before: 60, after: 360 },
    mark: time => value(time, { format: 'hourOfDay', level: 'secondary', typography: { size: 11 } }),
    now: paint(text(clock.shortTime, 'label', { size: 11 }), 'accent'),
    item: item => modify(text(item.title, 'name', { size: 13, lines: 1 }), padding({ horizontal: 8, vertical: 4 }), background('accentWash')),
  }),
})
```

`around` covers so many minutes before and after now. `hours: [8, 21]` covers today instead, and grows for an item outside those hours that isn't over. `brief` draws an item whose block is lower than `tall`.

Each event has its calendar's colour, which the Owner sets once for every widget. Use `item.color` with `tone` or `strip`, and `tinted: 'keep'` to hold on to it when the display's tiles are tinted.

---
title: Lists
description: Events, departures, tasks and forecasts, as many as the tile has room for.
---

| Use | For |
| --- | --- |
| `fitList` | Rows that matter alike. Shows as many whole rows as fit, and how many more there are |
| `repeatList` | The first few items, in a row or a column |
| `columns` | Items side by side where the later ones matter less, such as hours |

Each one hands you the item's fields.

## Fit as many as there is room for

```ts example="fit-list" sizes="4x2 4x4"
import { fitList, input, label, stack, strip, text, value, widget } from 'haku-sdk/widgets'

const calendar = input('calendar', 'calendar.events.v1')

export default widget('demo.tasks', '1.0.0', 'Tasks', [calendar], {
  '4x2..4x4': fitList(calendar.field('events'), {
    limit: 12,
    sortBy: item => item.start,
    end: item => item.end,
    empty: label('Nothing due'),
    row: item => stack({ axis: 'vertical' },
      stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 10 },
        strip(item.calendarIndex),
        stack({ axis: 'vertical', align: 'start', gap: 2 },
          text(item.title, 'name', { lines: 1 }),
          value(item.start, { format: 'relativeDay', level: 'secondary' }))),
    ),
  }),
})
```

| Option | Does |
| --- | --- |
| `row` | Draws one item. Put a row in a column, as above, or Haku gives it a tinted card. `align: 'stretch'` makes it as wide as the list |
| `limit` | The most rows to consider |
| `sortBy`, `end` | Orders the rows, and drops those that are over |
| `groupBy`, `heading` | Groups rows, usually by day, under a heading |
| `filter`, `pin` | Keeps only some rows, or moves some to the top |
| `mark` | Finds the first row that matches, such as what starts next |
| `days` | Only the next few days |
| `empty` | Shown when there are no rows |
| `remainder` | Draws the line for the rows that don't fit, in place of "2 more". `false` leaves it out |
| `linger` | Keeps a row that stops matching `filter` for some seconds, such as 2 |
| `flow` | `'wrap'` sets the rows one after the other, `gap` apart, on to a new line when they don't fit |
| `overflow` | `'scroll'` loops the rows that don't fit, from the top each time the page is shown. `'page'` adds arrows |

## What doesn't fit

A list ends with "2 more" when some rows don't fit. `remainder` draws that line from ordinary parts. It gets the words as `text`, how many as `count`, and the rows themselves as `items`. `count` is absent when Haku can't tell, such as when the report was cut short.

```ts
remainder: ({ text: words, count, items }) => stack({ axis: 'horizontal', align: 'center', gap: 5 },
  repeatList(items, { limit: 8, axis: 'horizontal', gap: 2, distinct: 'color',
    item: item => modify(strip(item.color), frame({ width: 3, height: 10 })) }),
  text(words, 'label', { size: 11 }),
  when(text('events', 'label', { size: 11 }), { field: count, present: true })),
```

`distinct` on a `repeatList` keeps the first item for each value, here one mark for each colour.

## Now and next

Compare a row's times with `clock.now` to tell what is on. `mark` finds the first row that matches, in the list's order, and any at the same time. `row`, `filter` and `pin` get that as `marked` in their second argument.

```ts example="now-next" sizes="4x2"
import { calendarInput, clock, fitList, paint, stack, text, value, when, widget } from 'haku-sdk/widgets'

const calendar = calendarInput('calendar', { span: 'upcoming', maxItems: 40 })

export default widget('demo.next', '1.0.0', 'Now and next', [calendar], {
  '4x2': fitList(calendar.events, {
    limit: 3,
    remainder: false,
    sortBy: item => item.start,
    end: item => item.end,
    mark: item => [{ field: item.allDay, equals: false }, { field: item.start, after: clock.now }],
    filter: (item, { marked }) => [{ any: [{ field: item.start, after: clock.now, not: true }, { field: marked, equals: true }] }],
    empty: text('Nothing coming up', 'label'),
    row: (item, { marked }) => stack({ axis: 'vertical', align: 'start', gap: 2 },
      when(paint(text('Now', 'caption'), 'accent'), { field: item.start, after: clock.now, not: true }),
      when(value(item.start, { format: 'duration', direction: 'until', level: 'secondary' }), { field: marked, equals: true }),
      text(item.title, 'name', { lines: 1 })),
  }),
})
```

## Rows with buttons

A row can hold a button whose arguments read the row. Give the list a `key` that tells rows apart, and use `overflow: 'page'`, so a row doesn't move away under a finger.

```ts example="page-list" sizes="4x3"
import { button, fitList, input, label, modify, padding, stack, text, widget } from 'haku-sdk/widgets'

const updates = input('updates', 'demo.updates.v1')

export default widget('demo.updates', '1.0.0', 'Updates', [updates], {
  '4x3': fitList(updates.field('items'), {
    limit: 40,
    key: item => item.id,
    overflow: 'page',
    empty: label('Everything is up to date'),
    row: item => stack({ axis: 'vertical', align: 'stretch' }, modify(stack({ axis: 'horizontal', align: 'center', justify: 'between', gap: 12 },
      text(item.name, 'name', { lines: 1 }),
      button(undefined, updates.action('update'), {
        label: 'Update', shape: 'pill', size: 'small', args: { id: item.id }, busy: [{ field: item.updating, equals: true }],
      }),
    ), padding({ horizontal: 0, vertical: 6 }))),
  }),
})
```

Make rows at least 40 units tall. On a short tile, put `pager()` in the header instead of under the rows. `demo.updates.v1` is a [capability of the extension's own](../modules/capabilities.md).

## Rows to tick off

A row can hold a `toggle` too. Its `args` say which row it is for. With a `filter` for what isn't done yet, a ticked row leaves the list, and `linger` keeps it a moment first, so a wrong tap can be taken back.

```ts example="tick-list" sizes="4x3"
import { fitList, icon, input, label, modify, padding, stack, text, toggle, widget } from 'haku-sdk/widgets'

const tasks = input('tasks', 'demo.tasks.v1')

export default widget('demo.to-do', '1.0.0', 'To-do', [tasks], {
  '4x3': fitList(tasks.field('items'), {
    limit: 40,
    key: item => item.id,
    filter: item => [{ field: item.done, equals: false }],
    linger: 2,
    empty: label('All done'),
    row: item => stack({ axis: 'vertical', align: 'stretch' }, toggle(item.done!, tasks.action('setDone'), {
      label: 'Done', arg: 'done', args: { id: item.id! }, plain: true,
      style: state => modify(stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 10 },
        icon('circle', undefined, 20, state.value), text(item.title, 'name', { lines: 1 }),
      ), padding({ horizontal: 0, vertical: 8 })),
    })),
  }),
})
```

Rows of a list with a `key` move to their new places when one comes or goes. A list that scrolls or has pages doesn't do this.

## Rows that wrap

`flow: 'wrap'` suits short things of different widths.

```ts example="wrap-list" sizes="4x2"
import { background, clip, fitList, input, modify, padding, text, widget } from 'haku-sdk/widgets'

const tasks = input('tasks', 'demo.tasks.v1')

export default widget('demo.shopping', '1.0.0', 'Shopping', [tasks], {
  '4x2': fitList(tasks.field('items'), {
    limit: 40, key: item => item.id, flow: 'wrap', gap: 8,
    row: item => modify(text(item.title, 'name', { size: 14, lines: 1 }), padding({ horizontal: 14, vertical: 8 }), background('accentWash'), clip(18)),
  }),
})
```

These lists take no headings, pages or scrolling.

## Repeat the first few

```ts example="repeat-list" sizes="4x4"
import { frame, icon, input, modify, repeatList, rule, span, stack, value, weatherCondition, widget } from 'haku-sdk/widgets'

const weather = input('weather', 'weather.forecast.v1')
const degrees = (field: Parameters<typeof value>[0]) => value(field, { digits: 0, unit: '°', unitStyle: 'compact' })

export default widget('demo.daily', '1.0.0', 'Daily', [weather], {
  '4x4': repeatList(weather.field('daily'), {
    limit: 8, fill: true, fit: true, separator: rule(),
    scale: { low: 'low', high: 'high' },
    item: (day, list) => stack({ axis: 'horizontal', align: 'center', gap: 10 },
      modify(value(day.time, { format: 'weekday' }), frame({ width: 36 })), icon(weatherCondition(day.condition)),
      modify(degrees(day.low), frame({ width: 32 })), span(day.low, day.high, list.low, list.high), degrees(day.high)),
  }),
})
```

- `fill` shares the room between the items, and `fit` shows only as many as fit.
- `ahead` keeps only the days after today.
- `sort: { by, order }` orders by a number. `count` and `sum` give `list.count`, `list.total` and `list.mean`, for a heading.
- `span` draws a bar from one number to another on a shared scale.

## Columns

```ts example="columns" sizes="4x2 6x2"
import { columns, icon, input, stack, value, weatherCondition, widget } from 'haku-sdk/widgets'

const weather = input('weather', 'weather.forecast.v1')

export default widget('demo.hours', '1.0.0', 'Hours', [weather], {
  '4x2..8x2': columns(weather.field('hourly'), {
    limit: 12, minWidth: 48,
    item: hour => stack({ axis: 'vertical', align: 'center', gap: 8 },
      value(hour.time, { format: 'hour', level: 'secondary' }),
      icon(weatherCondition(hour.condition), undefined, 28),
      value(hour.temperature, { digits: 0, unit: '°', unitStyle: 'compact' })),
  }),
})
```

## Several of a thing

An input with `multiple` reads as a list of what the Owner picked, in their order. Each entry has the capability's fields, and its name, colour and icon under `entry`.

```ts example="entries" sizes="4x2"
import { disc, icon, input, repeatList, stack, text, toggle, widget } from 'haku-sdk/widgets'

const lights = input('lights', 'light.power.v1', { multiple: { max: 4 } })

export default widget('demo.lights', '1.0.0', 'Lights', [lights], {
  '4x2': repeatList(lights.entries, {
    limit: 4, axis: 'horizontal', fill: true, gap: 8,
    item: light => stack({ axis: 'vertical', align: 'start', justify: 'between', fill: true },
      text(light['entry.name']!, 'body', { lines: 2 }),
      toggle(light.isOn!, lights.action('setPower'), {
        arg: 'isOn', label: 'Power', plain: true, style: state => disc(icon('lightbulb', undefined, 24, state.value), state.value),
      })),
  }),
})
```

A control in the repeated part acts on that entry's device. Controls work in `repeatList`, and buttons and toggles on the rows of a `fitList` too.

`combine` reads what the Owner picked as one: totals, and one sorted list of everyone's items.

```ts
const servers = input('servers', 'example.updates.v1', { multiple: { max: 8, combine: {
  count: 'sum', checkedAt: 'max', items: { by: ['name'] },
} } })

servers.all('count') // the total of all servers
servers.all('items') // one list; item['entry.name'] says which server
servers.missing      // how many don't answer
```

Numbers can be a `'sum'`, `'max'` works for times too, and `'first'` takes the first one's own. A button on a row of a joined list acts on that row's server.

---
title: How a widget works
description: Inputs, sizes, and the references a layout is made of.
---

A widget is data, not a component. You describe what it shows at each size, and Haku draws it in the display's theme, key colour, language and time zone.

```ts example="sensor" sizes="1x1 2x1 2x2"
import { caption, input, stack, value, widget } from 'haku-sdk/widgets'

const sensor = input('sensor', 'sensor.number.v1')
const reading = (scale: 's' | 'm' | 'l') =>
  value(sensor.field('value'), { scale, unit: sensor.field('unit'), unitStyle: 'compact', digits: 0, fallback: '—' })

export default widget('demo.sensor', '1.0.0', 'Sensor', [sensor], {
  '1x1': { padding: 'tight', root: reading('s') },
  '2x1': stack({ axis: 'horizontal', align: 'center', justify: 'between' }, caption('Humidity'), reading('s')),
  '2x2': stack({ axis: 'vertical', align: 'start', justify: 'between', fill: true }, caption('Humidity'), reading('l')),
})
```

`widget` takes a key, a version, a title, the inputs and the layouts. Settings, a palette and a drawer can follow.

## Inputs

An input is something the Owner picks when they place the widget. It names a **capability**: the shape of the data and the actions it has. `sensor.number.v1` is any number with a unit, whatever service it comes from. [Capabilities](../reference/capabilities.md) lists the ones Haku has, and you can [add your own](../modules/capabilities.md).

| Input | Reads |
| --- | --- |
| `input('light', 'light.power.v1')` | One thing |
| `input('light', 'light.power.v1', { optional: true })` | One thing, or nothing |
| `input('lights', 'light.power.v1', { multiple: { max: 8 } })` | Several, as a list in `lights.entries` |
| `historyInput(…)` | A sensor's past, for a [chart](charts.md) |
| `calendarInput(…)` | [Calendar events](time-and-weather.md#calendars) between two dates |

A widget without inputs is fine too, such as a clock.

## References

`sensor.field('value')` isn't a number. It is a reference that Haku fills in on the display, so you can't use it in your own `if` or arithmetic. Say what should happen instead:

| To | Use |
| --- | --- |
| Show a part only sometimes | `when(node, { field, equals: true })` |
| Format a number, a time or a countdown | `value(field, { digits, format })` |
| Join texts, leaving out what is missing | `joined(' · ', artist, album)` |
| Calculate in a drawing | `add`, `mul`, `mapClamp`, `select` in a [scene](drawing.md) |

Anything else belongs in the module. Have it report the finished value.

A condition is one of `equals`, `present`, `above`, `below`, `after`, `before`, `days`, `includes` or `among`. Add `not: true` to turn any but `present` and `includes` around. Several conditions must all hold, and `{ any: [...] }` holds when one does.

```ts
when(text('Low battery'), { field: battery.field('value'), below: 20 })
```

`after` and `before` compare two times, often with [`clock.now`](../reference/widgets.md), which moves on every minute, or `clock.today`. A whole day, such as `2026-12-26`, starts at midnight.

```ts
when(text('Overdue'), { field: task.field('due'), before: clock.today })
```

`days` holds when a time's day is over or among the next few: 1 is by today, 2 by tomorrow. It can read a setting, where 0 takes every day. Something without a time is by any day.

```ts
filter: task => [{ field: task.due, days: setting(settings, 'show') }]
```

## Sizes

A size is `columns x rows`. A range such as `'4x2..8x3'` uses one layout for every size in it, a list such as `'4x2, 6x3, 8x3'` uses it only for those sizes, and `page` is the [whole screen](full-page.md). People can place the widget only at the sizes you list.

A layout is a node, or an object with a `root` and options:

| Option | Does |
| --- | --- |
| `padding` | The space inside the tile: `tight`, `regular` (the default) or `loose` |
| `backdrop` | A node drawn under the content, across the whole tile |
| `shape: 'capsule'` | Round ends, for one row or one column. Same as `capsule(root)` |

`haku preview` shows every size, and `haku verify` checks that the content fits each one with long names and big numbers.

## Versions

Raise the widget's version whenever you change it. Haku keeps each published version, so a widget already on a display never changes under the same number.

---
title: Charts and gauges
description: Lines, bars, heatmaps, donuts and gauges.
---

A chart reads a list. For a sensor's past, ask for it with `historyInput`: Haku reads it from the integration and keeps it up to date.

## Lines

```ts example="line" sizes="4x2 2x2"
import { bleed, caption, chart, fit, historyInput, modify, plot, stack, value, verticalFade, widget, windowTime } from 'haku-sdk/widgets'

const room = historyInput('room', 'history.sample.v1', { window: '6h', resolution: 'raw', maxItems: 72 })
const reading = value(room.summary.latest, { scale: 'm', unit: room.field('unit'), unitStyle: 'compact', digits: 1, fallback: '—' })
const line = plot.line('room', 'at', 'value', { paint: 'accent', gaps: 'break', curve: 'monotone', endDot: true })

export default widget('demo.temperature', '1.0.0', 'Temperature', [room], {
  '4x2': stack({ axis: 'vertical', align: 'stretch', gap: 6, fill: true },
    stack({ axis: 'horizontal', align: 'baseline', justify: 'between' }, caption('Living room'), reading),
    chart({ sources: { room: room.series }, scales: { x: windowTime(), y: fit() }, axes: ['x', 'y'], summary: 'extrema' }, line)),
  '2x2': stack({ axis: 'vertical', align: 'stretch', gap: 6, fill: true },
    caption('Living room'), reading,
    modify(chart({
      sources: { room: room.series }, scales: { x: windowTime(), y: fit() }, summary: 'extrema',
      paints: { fade: verticalFade('accent', 0.35, 0) },
    }, plot.area('room', 'at', 'value', { paint: 'fade', baseline: 'plotMin', gaps: 'break', curve: 'monotone' }), line), bleed('horizontal'), bleed('bottom'))),
})
```

`sparkline(room.series, { x: 'at', y: 'value' })` and `lineChart(…)` are the same in one line.

| Ask for | Get | For |
| --- | --- | --- |
| `history.sample.v1` | `at`, `value` | A reading, such as a temperature |
| `history.envelope.v1` | `min`, `max`, `first`, `last` for each hour or day | A range over a longer time |
| `history.delta.v1` | `delta` for each hour or day | A meter, such as energy or rain |
| `history.state.v1` | `start`, `end`, `state` | When something was open or on |

`window` is `6h`, `24h`, `7d`, or midnight to midnight here with `localDay`, `local7d`, `local14d` and `localMonth`. `summary` has the latest, lowest, highest, mean and total, worked out by Haku. With `compare: 'previous'` it also has `change` and `changePercent`.

## Bars

```ts example="bars" sizes="4x2"
import { caption, chart, historyInput, plot, stack, value, widget, windowTime, zeroBased } from 'haku-sdk/widgets'

const meter = historyInput('meter', 'history.delta.v1', { window: 'localDay', resolution: 'hour', maxItems: 25 })

export default widget('demo.energy', '1.0.0', 'Energy today', [meter], {
  '4x2': stack({ axis: 'vertical', align: 'stretch', gap: 6, fill: true },
    stack({ axis: 'horizontal', align: 'baseline', justify: 'between' }, caption('Energy today'),
      value(meter.summary.total, { scale: 's', unit: meter.field('unit'), unitStyle: 'compact', digits: 1, fallback: '—' })),
    chart({ sources: { e: meter.series }, scales: { x: windowTime(), y: zeroBased() }, axes: ['x'], currentLabel: 'pill', summary: 'sum' },
      plot.bar('e', { x: 'start', x2: 'end', y: 'delta', paint: 'accent', cornerRadius: 'capsule', width: { ratio: 0.6 }, emphasis: 'current', future: 'dots' }),
      plot.rule(plot.mean('e', 'delta'), 'secondary'))),
})
```

## Several series

With `multiple`, a mark repeats for each thing the Owner picked. `paint: 'entry'` uses each one's colour.

```ts example="compare" sizes="4x3"
import { chart, fit, historyInput, plot, widget, windowTime } from 'haku-sdk/widgets'

const rooms = historyInput('rooms', 'history.sample.v1', { window: '6h', resolution: 'raw', maxItems: 72 }, { multiple: { max: 4 } })

export default widget('demo.rooms', '1.0.0', 'Rooms', [rooms], {
  '4x3': chart({ sources: { rooms: rooms.series }, scales: { x: windowTime(), y: fit() }, axes: ['x', 'y'], legend: 'latest', summary: 'compare' },
    plot.line('rooms', 'at', 'value', { paint: 'entry', gaps: 'break', curve: 'monotone' })),
})
```

## A chart of your own list

A source can be any list in a report. Here each item is a bar, named by its own field.

```ts example="categories" sizes="4x2"
import { categories, chart, fixedDomain, input, plot, widget } from 'haku-sdk/widgets'

const batteries = input('batteries', 'sensor.number.v1', { multiple: { max: 6 } })

export default widget('demo.batteries', '1.0.0', 'Batteries', [batteries], {
  '4x2': chart({ sources: { b: batteries.entries }, scales: { x: categories('entry.name'), y: fixedDomain(0, 100) }, axes: ['x'], summary: 'compare' },
    plot.bar('b', { x: 'entry.name', y: 'value', paint: 'accent', cornerRadius: 'capsule', track: true })),
})
```

| Mark | Draws |
| --- | --- |
| `plot.line`, `plot.area`, `plot.point` | A value over time |
| `plot.bar` | Bars, or ranges with `y2` |
| `plot.interval` | When something was on, from `state` history |
| `plot.rect` | A heatmap, with `hourOfDay` and `weekday` as its scales |
| `plot.parts` | Parts of a whole, as one bar or a donut |
| `plot.rule` | A line at a value, or at `plot.mean`, `plot.min` or `plot.max` |
| `plot.now` | An upright line at the time now |
| `plot.label` | The highest, lowest or latest value, written on the chart |

| Scale | For |
| --- | --- |
| `windowTime()`, `itemsTime()` | The time you asked for, or from the first item to the last |
| `fit()`, `zeroBased()`, `fixedDomain(0, 100)` | Values: around the data, from zero, or fixed |
| `categories(field)`, `band(field, count)` | One band for each item, or numbered cells |

## Gauges

```ts example="gauges" sizes="2x2 4x1"
import { caption, gauge, input, stack, value, widget } from 'haku-sdk/widgets'

const sensor = input('sensor', 'sensor.number.v1')
const reading = sensor.field('value')

export default widget('demo.humidity', '1.0.0', 'Humidity', [sensor], {
  '2x2': stack({ axis: 'vertical', align: 'stretch', gap: 6, fill: true },
    caption('Humidity'), gauge(reading, { in: [0, 100], style: 'arc', center: { digits: 0 } })),
  '4x1': stack({ axis: 'vertical', align: 'stretch', justify: 'between', gap: 6, fill: true },
    stack({ axis: 'horizontal', align: 'baseline', justify: 'between' }, caption('Humidity'), value(reading, { unit: '%', digits: 0 })),
    gauge(reading, { in: [0, 100], style: 'ticks', count: 48 })),
})
```

`style` is `ring`, `arc`, `half` or `ticks`.

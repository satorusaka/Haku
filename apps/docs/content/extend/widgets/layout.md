---
title: Layout
description: Rows, columns and grids, and how a widget gives way when space is short.
---

## Stacks

`stack` puts its children in a row or a column.

```ts example="stack" sizes="4x2"
import { caption, icon, input, stack, text, value, widget } from 'haku-sdk/widgets'

const washer = input('washer', 'sensor.number.v1')

export default widget('demo.washer', '1.0.0', 'Washer', [washer], {
  '4x2': stack({ axis: 'vertical', align: 'stretch', justify: 'between', fill: true },
    stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 10 },
      icon('local_laundry_service', undefined, 24),
      text('Washer', 'name', { lines: 1 }),
    ),
    stack({ axis: 'horizontal', align: 'baseline', justify: 'between' },
      value(washer.field('value'), { scale: 'l', unit: 'min', digits: 0 }),
      caption('Rinsing'),
    ),
  ),
})
```

| Option | Values |
| --- | --- |
| `axis` | `horizontal` or `vertical` |
| `align` | Across the axis: `start`, `center`, `end`, `stretch`, `baseline` |
| `justify` | Along the axis: `start`, `center`, `end`, `between`. A row spreads its children (`between`) unless you say otherwise |
| `gap` | Space between children |
| `fill` | Takes all the room its parent has |

Sizes are in units. One unit is a pixel at 100% zoom, and a grid cell is 80 units.

## Grids

Use `grid` when things must line up in both directions. A track is `fixed(size)`, `intrinsic()` (as big as its content) or `flex(weight)` (a share of the rest).

```ts example="grid" sizes="4x2"
import { caption, cell, flex, grid, input, intrinsic, value, widget } from 'haku-sdk/widgets'

const weather = input('weather', 'weather.forecast.v1')
const number = (name: 'humidity' | 'uvIndex' | 'windSpeed' | 'feelsLike') => value(weather.field(name), { scale: 's', digits: 0, fallback: '—' })

export default widget('demo.outside', '1.0.0', 'Outside', [weather], {
  '4x2': grid([flex(), flex()], [intrinsic(), flex(), intrinsic(), flex()], [
    cell(1, 1, caption('Feels like')), cell(1, 2, caption('Humidity')),
    cell(2, 1, number('feelsLike')), cell(2, 2, number('humidity')),
    cell(3, 1, caption('Wind')), cell(3, 2, caption('UV')),
    cell(4, 1, number('windSpeed')), cell(4, 2, number('uvIndex')),
  ], 4),
})
```

`cell(row, column, node, rowSpan, columnSpan)` counts rows and columns from 1.

## Modifiers

`modify` changes a node. Modifiers apply in the order you list them, so padding before a background sits inside it.

```ts example="modifiers" sizes="4x1"
import { background, clip, frame, icon, input, modify, padding, stack, text, widget } from 'haku-sdk/widgets'

const door = input('door', 'sensor.state.v1')

export default widget('demo.door', '1.0.0', 'Door', [door], {
  '4x1': { padding: 'tight', root: stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 12, fill: true },
    modify(icon('door_front', undefined, 24), padding(14), background('accentWash'), clip('concentric')),
    modify(text(door.field('label'), 'name', { lines: 1 }), frame({ width: 'fill' })),
  ) },
})
```

| Modifier | Does |
| --- | --- |
| `padding(8)` | Space around the node. `padding({ horizontal, vertical })` for two sizes |
| `frame({ width, height })` | A fixed size, or `'fill'` for all the room there is. `maxWidth: '50%'` is the most of its stack's width it takes |
| `background('surface')` | A colour behind it: `surface`, `accent`, `accentWash` or `primary` |
| `clip(8)` | Round corners. `clip('concentric')` follows the tile's own corner |
| `bleed('all')` | Reaches past the padding to the tile's edge, for pictures, charts and controls |
| `overlay(node, 'topEnd')` | Draws a node on top, without taking space |
| `over(scene)` | Draws a [scene](drawing.md#over-other-things) over the whole node, or over each line of its text |
| `tone(item.color)` | Paints the node and its accent text in a colour |
| `scaleToFill()` | Grows the node, type included, until it fills its room |

## When space is short

Text ends in an ellipsis when its stack runs out of width. Numbers, icons and controls never shrink.

- `layoutPriority(1)` keeps a node's width longer than its neighbours'. `fixedSize()` never lets it shrink.
- `optional(node)` drops out whole when it doesn't fit, and `preferred(node)` after it.
- `alternatives(wide, narrow)` uses the first one that fits. Each must show the same required things. Text always fits by getting shorter, so `fixedSize()` is what makes the first one below give way.

```ts example="alternatives" sizes="4x1 2x2"
import { alternatives, fixedSize, icon, input, label, modify, stack, text, widget } from 'haku-sdk/widgets'

const player = input('player', 'media.playback.v1')
const note = icon('music_note', undefined, 24)
const title = text(player.field('title'), 'name', { lines: 1 })
const artist = label(player.field('artist'))

export default widget('demo.playing', '1.0.0', 'Playing', [player], {
  '2x1..4x2': alternatives(
    stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 12 }, note, modify(title, fixedSize()), modify(artist, fixedSize())),
    stack({ axis: 'vertical', align: 'start', gap: 4 }, note, title, artist),
  ),
})
```

## Tiles

A layout can change the tile itself:

| Layout | Tile |
| --- | --- |
| `capsule(root)` | Round ends. A 1×1 becomes a circle |
| `lit(root, { when })` | Lit in the key colour while the conditions hold, for something that is on |
| `attention(root, when)` | Amber while they hold, such as a door left open |
| `artwork(root, { image })` | Takes a picture's colour, or shows the picture with `fill: 'image'` |
| `weatherTint(root, condition)` | The colour of the weather |

```ts example="tiles" sizes="2x1 1x1 2x2"
import { attention, capsule, icon, input, lit, stack, text, widget } from 'haku-sdk/widgets'

const lamp = input('lamp', 'light.power.v1')
const on = [{ field: lamp.field('isOn'), equals: true }]
const glyph = icon('lightbulb', undefined, 24, lamp.field('isOn'))

export default widget('demo.lamp', '1.0.0', 'Lamp', [lamp], {
  '2x1': lit(capsule(stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 10 }, glyph, text('Lamp', 'name'))), { when: on }),
  '1x1': lit(capsule(glyph), { when: on }),
  '2x2': attention(stack({ axis: 'vertical', align: 'start', justify: 'between', fill: true }, glyph, text('Left on', 'name')), on),
})
```

---
title: Drawing
description: Lines, arcs, shapes and hands, for what the other parts can't show.
---

A scene draws marks on a canvas of its own. Give it a size, such as `[100, 100]`, and Haku scales it to fit. `'fill'` draws in the tile's own units, from edge to edge.

```ts example="scene" sizes="2x2 4x4"
import { bleed, clock, hand, modify, mul, repeat, rotate, line, scene, widget } from 'haku-sdk/widgets'

const face = scene([100, 100], [
  repeat(60, i => rotate(mul(i, 6), 50, 50, line(50, 4, 50, 7, 0.6, 'secondary'))),
  repeat(12, i => rotate(mul(i, 30), 50, 50, line(50, 4, 50, 10, 1.4, 'accent'))),
  hand(clock.hourAngle, 26, 4, 'primary', { sweep: 'hour' }),
  hand(clock.minuteAngle, 12, 2.4, 'primary', { sweep: 'minute' }),
], { equivalent: clock.shortTime, cadence: 'minute' })

export default widget('demo.watch', '1.0.0', 'Watch', [], { '2x2..4x4': face })
```

`equivalent` is what the drawing says in words, for a screen reader. `cadence: 'minute'` redraws a clock each minute, and `sweep` turns a hand smoothly in between.

## Marks

| Mark | Draws |
| --- | --- |
| `line(x1, y1, x2, y2, stroke, paint)` | A line. `{ cap, dash, trim }` as a last argument |
| `rect(x, y, width, height, fill, radius)` | A rectangle |
| `circle(center, radius, fill)` | A disc |
| `arc(center, radius, start, sweep, paint, stroke)` | Part of a circle, in degrees clockwise from three o'clock |
| `path(commands, options)` | Any shape |
| `dots(at, pattern, spacing, fill, options)` | [Dots on a grid](#dots-on-a-grid) |
| `sceneText(at, text, size, paint, options)` | Text or a number |
| `group(marks, options)` | Several marks, turned, moved, clipped or faded together |
| `repeat(count, i => mark)` | The same mark up to 400 times |

Paints are `primary`, `secondary`, `accent`, `track`, `level`, `levelStrong` and `levelFaint`, or a colour from the widget's palette. They follow the theme. A gradient is a paint too.

## Gradients

Name a gradient under `paints` and use the name wherever a mark takes a paint, for a fill, a line or text.

| `type` | Runs |
| --- | --- |
| `linear` | From the point `from` to the point `to` |
| `radial` | From `center` out to `radius` |
| `angular` | Around `center`, clockwise from `start` over `sweep` degrees. They default to 0, which is three o'clock, and 360 |

A stop is `[offset, paint, opacity]`, with the offset and the opacity from 0 to 1. Write the opacity as `{ light, dark }` to give each theme its own.

```ts example="scene-gradient" sizes="2x2"
import { arc, input, mapClamp, scene, sceneText, widget } from 'haku-sdk/widgets'

const battery = input('battery', 'sensor.number.v1')
const turn = mapClamp(battery.field('value'), 0, 100, 1, 270)

const ring = scene([100, 100], [
  arc([50, 50], 40, 135, 270, 'track', 10, { cap: 'round' }),
  arc([50, 50], 40, 135, turn, 'charge', 10, { cap: 'round' }),
  sceneText([50, 50], battery.field('value'), 26, 'primary'),
], {
  equivalent: battery.field('value'),
  paints: { charge: { type: 'angular', center: [50, 50], start: 135, sweep: turn, stops: [[0, 'accent', 0.15], [1, 'accent']] } },
})

export default widget('demo.battery-ring', '1.0.0', 'Battery ring', [battery], { '2x2': ring })
```

The points, the radius and the angles take references and calculations like any number of a mark, so a gradient can follow a value or `sceneSize`. Beyond a shorter `sweep`, the end colours carry on, so a round line end keeps its colour. A [chart's](charts.md) gradients take plain numbers, as shares of the plot.

## Dots on a grid

`dots` turns rows of text into evenly spaced dots, for maps, pixel art and heat maps. `a` is a dot in the first fill, `b` in the second and so on up to `i`. A `.` is an empty place. `at` is the top left of the grid, and `spacing` the distance from one dot to the next.

```ts example="scene-dots" sizes="2x2"
import { dots, scene, widget } from 'haku-sdk/widgets'

const invader = scene([110, 110], [
  dots([0, 15], [
    '..a.....a..',
    '...a...a...',
    '..aaaaaaa..',
    '.aabaaabaa.',
    'aaaaaaaaaaa',
    'a.aaaaaaa.a',
    'a.a.....a.a',
    '...aa.aa...',
  ], 10, ['accent', 'secondary'], { shape: 'square', size: 10 }),
], { equivalent: 'Invader' })

export default widget('demo.invader', '1.0.0', 'Invader', [], { '2x2': invader })
```

Dots are round and two thirds of `spacing` wide, unless you give a `shape` or `size`.

The pattern can be a text field of your report, with a line break between rows. It holds up to 4,096 characters and 128 places each way. A number repeats what follows it, so `12.3a` is twelve empty places and three dots:

```ts
const pattern = rows.map(row => row.replace(/(.)\1{2,}/g, run => run.length + run[0])).join('\n')
```

## Numbers from data

A mark takes a reference wherever it takes a number. Calculate with `add`, `sub`, `mul`, `div`, `min`, `max`, `clamp`, `sinDeg` and `cosDeg`. `mapClamp(value, 0, 100, 0, 270)` turns one range into another, and `select(condition, yes, no)` chooses. `glide(mark)` moves it there smoothly when the value changes.

```ts example="scene-data" sizes="2x2 4x2"
import { add, div, glide, input, mapClamp, mul, rect, repeat, scene, sceneSize, sub, widget } from 'haku-sdk/widgets'

const tank = input('tank', 'sensor.number.v1')
const top = mapClamp(tank.field('value'), 0, 100, sceneSize.height, 0)

const level = scene('fill', [
  glide(rect(0, top, sceneSize.width, sub(sceneSize.height, top), 'levelStrong')),
  repeat(4, i => rect(0, mul(add(i, 1), div(sceneSize.height, 5)), 12, 1, 'secondary')),
], { equivalent: tank.field('value'), unit: '%' })

export default widget('demo.tank', '1.0.0', 'Water tank', [tank], {
  '2x2..4x2': { padding: 0, root: level },
})
```

`sceneSize` is the room a `'fill'` scene has.

## Strokes that draw themselves

`trim: [0, 0.5]` draws the first half of a line, an arc or a path. Both ends take a reference or a calculation, from 0 to 1. `pen(mark)` is a `glide` at the pace of a pen, so the stroke draws itself when its `trim` changes.

```ts example="pen" sizes="2x2"
import { arc, circle, glide, input, path, pen, scene, select, widget } from 'haku-sdk/widgets'

const door = input('door', 'control.power.v1')
const locked = door.field('isOn')

const tick = scene([24, 24], [
  arc([12, 12], 10, 0, 360, 'track', 1.5),
  glide(circle([12, 12], select(locked, 10.5, 0), 'accent')),
  pen(path([['M', 7, 12.6], ['L', 10.4, 16], ['L', 17.2, 8.8]], { stroke: 2, paint: 'tick', cap: 'round', trim: [0, select(locked, 1, 0)] })),
], { equivalent: 'Locked' })

export default widget('demo.locked', '1.0.0', 'Locked', [door], { '2x2': tick }, {}, { tick: { light: '#ffffff', dark: '#131417' } })
```

A `select` on a yes-or-no field moves between its two numbers. With reduced motion, the old drawing fades into the new one instead.

## Over other things

`over(scene)` is a [modifier](layout.md#modifiers) that draws over a node, at the node's size. It takes no room and no taps. `inset` makes it smaller, or larger when negative, and `behind: true` puts it behind the node.

`each: 'line'` draws it over each line of the node's text. `sceneLine.index` is the line it is on and `sceneLine.count` how many there are, so the lines can take turns.

```ts
modify(text(item.title), over(scene('fill', [
  pen(line(0, div(sceneSize.height, 2), sceneSize.width, div(sceneSize.height, 2), 1.5, 'accent', {
    trim: [0, clamp(sub(mul(select(item.done, 1, 0), sceneLine.count), sceneLine.index), 0, 1)],
  })),
], { equivalent: 'Crossed out' }), { each: 'line' }))
```

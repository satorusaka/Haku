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
| `line(x1, y1, x2, y2, stroke, paint)` | A line. `{ cap, dash }` as a last argument |
| `rect(x, y, width, height, fill, radius)` | A rectangle |
| `circle(center, radius, fill)` | A disc |
| `arc(center, radius, start, sweep, paint, stroke)` | Part of a circle, in degrees clockwise from three o'clock |
| `path(commands, options)` | Any shape |
| `sceneText(at, text, size, paint, options)` | Text or a number |
| `group(marks, options)` | Several marks, turned, moved, clipped or faded together |
| `repeat(count, i => mark)` | The same mark up to 400 times |

Paints are `primary`, `secondary`, `accent`, `track`, `level`, `levelStrong` and `levelFaint`, or a colour from the widget's palette. They follow the theme.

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

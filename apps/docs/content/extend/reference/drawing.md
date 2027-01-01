---
title: Drawing reference
description: Scenes, their marks, and arithmetic on data.
---

## Scenes

### scene

```ts
scene(size: readonly [number,number] | 'fill', marks: WidgetSceneMark[], options)
```

A drawing. `size` is its own `[width, height]`, scaled to fit, or `'fill'` to draw in the tile's units.

| Option | Type | |
| --- | --- | --- |
| `equivalent` * | `string \| WidgetSceneNumber` | What it says in words, or its value |
| `fallback` | `string` | Said when there is no value |
| `unit` | `string` | Said after the value |
| `cadence` | `'minute'` | Draws again every minute |
| `align` | `'start' \| 'end'` | Where it sits when its box has another shape |
| `paints` | `Record<string, WidgetScenePaint>` | Gradients, by a name of your own |
| `clips` | `Record<string, WidgetSceneClip>` | Shapes to clip to, by a name of your own |

### sceneSize

The room the scene has. Use it in a `'fill'` scene to reach the edges.

| Name | |
| --- | --- |
| `width` | How wide it is |
| `height` | How tall it is |

### sceneLine

Which line of the text an `over` with `each: 'line'` draws over, from 0, and how many there are.

| Name | |
| --- | --- |
| `index` | Which line, from 0 |
| `count` | How many lines there are |

## Marks

### line

```ts
line(x1: WidgetSceneNumber, y1: WidgetSceneNumber, x2: WidgetSceneNumber, y2: WidgetSceneNumber, stroke?: WidgetSceneNumber, paint?: string, style?)
```

A line.

### rect

```ts
rect(x: WidgetSceneNumber, y: WidgetSceneNumber, width: WidgetSceneNumber, height: WidgetSceneNumber, fill: string, radius?: WidgetSceneNumber)
```

A rectangle, with round corners if you give a radius.

### circle

```ts
circle(center: [WidgetSceneNumber, WidgetSceneNumber], radius: WidgetSceneNumber, fill: string)
```

A filled circle.

### arc

```ts
arc(center: [WidgetSceneNumber, WidgetSceneNumber], radius: WidgetSceneNumber, start: WidgetSceneNumber, sweep: WidgetSceneNumber, paint?: string, stroke?: WidgetSceneNumber, style?)
```

Part of a circle, in degrees clockwise from three o'clock.

### path

```ts
path(commands: WidgetSceneCommand[], options?)
```

Any shape, as commands: `M`, `L`, `Q`, `C` and `Z`.

| Option | Type | |
| --- | --- | --- |
| `join` | `'round' \| 'bevel'` | How corners meet |
| `fill` | `string` | Fills it with a paint |
| `cap` | `'square' \| 'round' \| 'butt'` | How a line ends |
| `transition` | `WidgetSceneTransition` | `move` glides to new values, and `draw` is slower, for a `trim` |
| `paint` | `string` | Its colour |
| `trim` | `[WidgetSceneNumber, WidgetSceneNumber]` | Draw only the part of the stroke between these fractions of its length, 0 to 1, such as `[0, select(done, 1, 0)]` for a line that draws itself. Not with `dash` |
| `stroke` | `WidgetSceneNumber` | How thick its line is |
| `dash` | `WidgetSceneNumber[]` | The lengths of dashes and gaps, in turn |
| `fillRule` | `'nonzero' \| 'evenodd'` | `evenodd` leaves holes where the path crosses itself |

### dots

```ts
dots(at: [WidgetSceneNumber, WidgetSceneNumber], pattern: string | string[]|WidgetRef, spacing: WidgetSceneNumber, fill?: string | string[], options?)
```

Dots on an even grid, from rows of text: maps, pixel art, heat maps. `a` to `i` is a dot in the first to ninth `fill`, `.` or a space is an empty place, and a number repeats what follows it. `at` is the grid's top left and `spacing` the side of a place.

| Option | Type | |
| --- | --- | --- |
| `size` | `WidgetSceneNumber` | How wide a dot is. Two thirds of `spacing` if left out |
| `shape` | `'square'` | Dots are round if left out |

### sceneText

```ts
sceneText(at: [WidgetSceneNumber, WidgetSceneNumber], text: string | WidgetSceneNumber, size: WidgetSceneNumber, paint?: string, options?)
```

Text or a number, centred on the height of `at`.

| Option | Type | |
| --- | --- | --- |
| `family` | `'serif' \| 'sans' \| 'rounded' \| 'mono'` | Its typeface |
| `weight` | `number \| WidgetNamedWeight` | A name, or a number from 1 to 1,000 |
| `width` | `number \| WidgetNamedWidth` | A name, or a percentage from 25 to 151 |
| `roundness` | `number \| WidgetNamedRoundness` | A name, or a number from 0 to 100 |
| `numerals` | `'tabular' \| 'proportional'` | `tabular` digits are equally wide |
| `italic` | `boolean` | Slanted |
| `caseForms` | `boolean` | Centres a colon or a dash on the digits |
| `anchor` | `'start' \| 'middle' \| 'end'` | Which part of the text is at the point |
| `digits` | `number \| WidgetRef` | How many decimals |
| `suffix` | `string` | Drawn after a number, such as ° |
| `grouping` | `false` | `false` writes 2026, not 2,026 |
| `case` | `'upper'` | Draws capitals |
| `maxWidth` | `WidgetSceneNumber` | Draws longer text smaller |

### hand

```ts
hand(angle: WidgetSceneNumber, endpointY: WidgetSceneNumber, stroke: WidgetSceneNumber, paint?: string, options?)
```

A clock hand that turns around (50, 50). `sweep` turns it smoothly instead of once a minute.

| Option | Type | |
| --- | --- | --- |
| `sweep` | `'minute' \| 'hour' \| 'second'` | Turns smoothly, as this hand |

## Groups

### group

```ts
group(children: WidgetSceneMark[], options?)
```

Marks turned, moved, clipped or faded together.

| Option | Type | |
| --- | --- | --- |
| `opacity` | `WidgetSceneNumber` | 0 to 1 |
| `shadow` | `'soft'` | A soft shadow under it |
| `sweep` | `WidgetSceneSweep` | Turns smoothly, as this hand. `rotate` must use the same angle of `clock` |
| `clip` | `string` | The name of a clip, or `tile` for the tile's shape |
| `transition` | `WidgetSceneTransition` | `move` glides to new values, and `draw` is slower |
| `transforms` | `WidgetSceneTransform[]` | Moves, turns or resizes it |
| `rotate` | `[WidgetSceneNumber, WidgetSceneNumber, WidgetSceneNumber]` | An angle, and the point it turns around |
| `blur` | `number` | How much to blur it, at most 12. Draw lit marks again in a blurred group for a glow |

### rotate

```ts
rotate(angle: WidgetSceneNumber, cx: WidgetSceneNumber, cy: WidgetSceneNumber, ...children: WidgetSceneMark[])
```

Turns marks around a point.

### repeat

```ts
repeat(count: number | { count:WidgetSceneNumber;max:number }, body: (i:WidgetRef)=>WidgetSceneMark)
```

The same mark several times. For a count that depends on data, pass `{ count, max }`.

### index

The number of this copy inside `repeat`.

### glide

```ts
glide(mark: WidgetSceneMark)
```

Moves a mark to its new place smoothly when its value changes.

### pen

```ts
pen(mark: WidgetSceneMark)
```

Draws a stroke like a pen when its `trim` changes: a slower `glide`.

### transform

```ts
transform(kind: 'translate', x: WidgetSceneNumber, y: WidgetSceneNumber)
```

Moves a group, in its `transforms`.

### rotation

```ts
rotation(angle: WidgetSceneNumber, x: WidgetSceneNumber, y: WidgetSceneNumber)
```

Turns a group, in its `transforms`.

### scale

```ts
scale(factor: WidgetSceneNumber)
```

Makes a group larger or smaller, in its `transforms`.

## Numbers

### add

```ts
add(a: WidgetSceneNumber, b: WidgetSceneNumber)
```

Adds.

### sub

```ts
sub(a: WidgetSceneNumber, b: WidgetSceneNumber)
```

Subtracts.

### mul

```ts
mul(a: WidgetSceneNumber, b: WidgetSceneNumber)
```

Multiplies.

### div

```ts
div(a: WidgetSceneNumber, b: WidgetSceneNumber)
```

Divides.

### min

```ts
min(a: WidgetSceneNumber, b: WidgetSceneNumber)
```

The smaller one.

### max

```ts
max(a: WidgetSceneNumber, b: WidgetSceneNumber)
```

The larger one.

### clamp

```ts
clamp(value: WidgetSceneNumber, low: WidgetSceneNumber, high: WidgetSceneNumber)
```

Keeps a value between two others.

### mapClamp

```ts
mapClamp(value: WidgetSceneNumber, a: WidgetSceneNumber, b: WidgetSceneNumber, c: WidgetSceneNumber, d: WidgetSceneNumber)
```

Turns a value between `a` and `b` into one between `c` and `d`, and stops at the ends.

### sinDeg

```ts
sinDeg(angle: WidgetSceneNumber)
```

The sine of an angle in degrees.

### cosDeg

```ts
cosDeg(angle: WidgetSceneNumber)
```

The cosine of an angle in degrees.

### coalesce

```ts
coalesce(a: WidgetSceneNumber, b: WidgetSceneNumber)
```

The first value, or the second while the first is missing.

### select

```ts
select(condition: boolean | WidgetRef | WidgetSceneComparison, yes: WidgetSceneNumber, no: WidgetSceneNumber)
```

`yes` while the condition holds, else `no`.

### compare

```ts
compare(op: 'eq' | 'lt' | 'lte' | 'gt' | 'gte', a: WidgetSceneNumber, b: WidgetSceneNumber)
```

Compares two numbers, for `select`.

---
title: Chart reference
description: Charts, their marks and their scales.
---

## Charts

### chart

```ts
chart(options, ...marks: WidgetChartMark[])
```

Draws marks over shared scales. `summary` says which words a screen reader gets.

| Option | Type | |
| --- | --- | --- |
| `scales` * | `WidgetChartScales` | How to place values: `x`, `y` and `color` |
| `summary` * | `'sum' \| 'compare' \| 'latest' \| 'extrema' \| 'transitions'` | What a screen reader gets: the latest value, the lowest and highest, a comparison, a total, or when it changed |
| `sources` * | `Record<string, WidgetRef & { each?: string }>` | The lists to draw, by a name of your own |
| `axes` | `('x' \| 'y')[]` | Which axes to draw |
| `legend` | `'latest'` | Names each series, with its latest value |
| `paints` | `Record<string, WidgetChartPaint>` | Gradients, by a name of your own. `[0, 0]` is the top left and `[1, 1]` the bottom right |
| `currentLabel` | `'pill'` | Puts the label of the current period in a pill |
| `reveal` | `boolean` | Draws the lines in from the left when the chart first comes on screen |

### sparkline

```ts
sparkline(series: WidgetRef, options)
```

A line without axes.

| Option | Type | |
| --- | --- | --- |
| `x` * | `string` | The field for time |
| `y` * | `string` | The field for the value |
| `unit` | `string` | Drawn after the number |
| `domain` | `[number, number]` | A scale from one number to another |
| `curve` | `'linear' \| 'stepAfter' \| 'monotone'` | How to join the points |
| `paint` | `string` | Its colour |

### lineChart

```ts
lineChart(series: WidgetRef, options)
```

A line with a time and a value axis.

| Option | Type | |
| --- | --- | --- |
| `x` * | `string` | The field for time |
| `y` * | `string` | The field for the value |
| `unit` | `string` | Drawn after the number |
| `domain` | `[number, number]` | A scale from one number to another |
| `curve` | `'linear' \| 'stepAfter' \| 'monotone'` | How to join the points |
| `paint` | `string` | Its colour |

## Marks

### plot

The marks of a chart. `source` is a name from the chart's `sources`, and `x` and `y` are fields of its items.

| Name | |
| --- | --- |
| `line(source: string, x: string, y: string, options)` | A line. `gaps: 'break'` stops it where data is missing, and `endDot` marks the latest point. `nowDot` marks where it is now, and `past: 'faint'` draws what came before now fainter |
| `area(source: string, x: string, y: string, options)` | The room under a line |
| `point(source: string, x: string, y: string, options)` | A dot for each item |
| `bar(source: string, options)` | A bar for each item, or from `y` to `y2` for a range |
| `interval(source: string, options)` | A block from `x` to `x2`, for when something was open or on |
| `rect(source: string, options)` | A cell for each item, coloured by the chart's `color` scale. For a heatmap |
| `rule(value: number \\| WidgetRef \\| WidgetChartStat, paint: string, label?: string, options?)` | A line across at a value: a number, a number setting, or `plot.mean`, `plot.min` or `plot.max`. `{value}` in the label is that number: `plot.rule(plot.mean('e', 'delta'), 'secondary', '{value} AVG')` |
| `now(paint: string)` | An upright line at the time now |
| `label(source: string, stat: 'max' \\| 'min' \\| 'latest', field: string, paint?: string, options?)` | The lowest, highest or latest value, written at its point, with a `unit` and `digits` if you set them |
| `max(source: string, field: string)` | A field's highest value, for `plot.rule` |
| `min(source: string, field: string)` | A field's lowest value, for `plot.rule` |
| `mean(source: string, field: string)` | A field's average, for `plot.rule` |
| `parts(source: string, options)` | Parts of a whole, one for each item: `shape: 'bar'` is one split bar and `'ring'` a donut, with the total in the middle if you set `center`. `paint: 'entry'` gives each part its item's colour |

#### plot.line

| Option | Type | |
| --- | --- | --- |
| `paint` * | `string` | Its colour |
| `past` | `'faint'` | `faint` draws the part of the line before now fainter, on a time scale |
| `pattern` | `'solid' \| 'dash' \| 'dot'` | Solid, dashed or dotted |
| `gaps` | `'break'` | `break` stops at missing data |
| `curve` | `'linear' \| 'stepAfter' \| 'monotone'` | How to join the points |
| `stroke` | `number` | How thick it is |
| `endDot` | `boolean` | A dot on the latest point |
| `nowDot` | `boolean` | On a time scale: a dot where the line is now |

#### plot.area

| Option | Type | |
| --- | --- | --- |
| `paint` * | `string` | Its colour |
| `baseline` | `number \| 'plotMin'` | `plotMin` starts at the bottom of the plot, not at 0 |
| `gaps` | `'break'` | `break` stops at missing data |
| `curve` | `'linear' \| 'stepAfter' \| 'monotone'` | How to join the points |

#### plot.point

| Option | Type | |
| --- | --- | --- |
| `paint` * | `string` | Its colour |
| `radius` | `number` | How big the dots are |

#### plot.bar

| Option | Type | |
| --- | --- | --- |
| `paint` * | `string` | Its colour |
| `x` * | `string` | The field for its column |
| `y` * | `string` | The field for the value |
| `width` | `number \| { ratio: number }` | In pixels, or a share of its column |
| `baseline` | `number \| 'plotMin'` | `plotMin` starts at the bottom of the plot, not at 0 |
| `emphasis` | `WidgetChartEmphasis` | Which bars stand out |
| `track` | `boolean \| { cut: number \| WidgetRef }` | Draws the empty part. `{ cut }` marks a value on it, such as a goal |
| `x2` | `string` | The field for when its period ends |
| `y2` | `string` | The field for its other end, such as a day's highest |
| `cornerRadius` | `number \| 'capsule'` | In pixels, or `capsule` for round ends |
| `squareBase` | `boolean` | Keeps the foot square |
| `currentDot` | `string` | A field to mark with a dot on the current bar |
| `future` | `'dots'` | Dots for the hours or days still to come |
| `dividers` | `boolean` | Dashed lines between bars |

#### plot.interval

| Option | Type | |
| --- | --- | --- |
| `paint` * | `string` | Its colour |
| `x` * | `string` | The field for when it starts |
| `x2` * | `string` | The field for when it ends |
| `emphasis` | `'current'` | Makes earlier ones quieter |
| `cornerRadius` | `number \| 'capsule'` | In pixels, or `capsule` for round ends |
| `where` | `{ field: string; equals: string \| number \| boolean }` | Only items that match |
| `openEnd` | `'asOf'` | Draws one without an end up to now |

#### plot.rect

| Option | Type | |
| --- | --- | --- |
| `color` * | `string` | The field for its colour |
| `x` * | `string` | The field for its column |
| `y` * | `string` | The field for its row |
| `shape` | `'dot' \| 'cell'` | `dot` draws dots that grow with the value |

#### plot.rule

| Option | Type | |
| --- | --- | --- |
| `align` | `'start' \| 'end'` | Where its label sits |

#### plot.label

| Option | Type | |
| --- | --- | --- |
| `unit` | `string` | Written after the number |
| `digits` | `0 \| 1 \| 2` | How many decimals |

#### plot.parts

| Option | Type | |
| --- | --- | --- |
| `value` * | `string` | The field for its share |
| `shape` * | `'ring' \| 'bar'` | A split bar, or a donut |
| `paint` * | `string` | Its colour |
| `gap` | `number` | The space between parts |
| `center` | `{ total: true; unit?: string }` | Shows the total in the middle of a ring |
| `thickness` | `number` | How thick it is |

## Time and columns

### windowTime

```ts
windowTime()
```

Time across the whole window the history was asked for.

### itemsTime

```ts
itemsTime(options?)
```

Time from the first item to the last, for a forecast. `padding: 'halfStep'` puts each point in the middle of its column.

| Option | Type | |
| --- | --- | --- |
| `padding` | `'halfStep'` | Room for half a column at each end |

### band

```ts
band(field: string, count: number)
```

Columns or rows numbered from 0, read from a field.

### hourOfDay

```ts
hourOfDay(field: string)
```

24 columns, one for each hour of the household's day. For a heatmap.

### weekday

```ts
weekday(field: string)
```

7 rows, one for each day from Monday. For a heatmap.

### categories

```ts
categories(field: string)
```

One column for each item, named by a field.

## Values and colours

### fit

```ts
fit(unit?: string, options?)
```

Fits the values, without reaching zero. `minSpan` keeps small changes small, `fixed` lets the Owner set the scale, and `room` keeps pixels free above and under the values, such as for labels.

| Option | Type | |
| --- | --- | --- |
| `padding` | `'auto' \| 'none'` | `none` takes the space above and below away |
| `fixed` | `{ when: WidgetRef; min: number \| WidgetRef; max: number \| WidgetRef }` | The Owner's own scale: from `min` to `max` while `when` is on |
| `resolution` | `number` | The smallest change worth showing |
| `minSpan` | `number` | The scale covers at least this much, so small changes look small |
| `room` | `{ top?: number; bottom?: number }` | Pixels kept free above the highest value and under the lowest, such as for labels, or for words laid over the foot of the chart. Areas still reach the foot of the plot |

### zeroBased

```ts
zeroBased(unit?: string, options?)
```

Fits the values and always reaches zero, for bars.

| Option | Type | |
| --- | --- | --- |
| `fixed` | `{ when: WidgetRef; min: number \| WidgetRef; max: number \| WidgetRef }` | The Owner's own scale: from `min` to `max` while `when` is on |
| `room` | `{ top?: number; bottom?: number }` | Pixels kept free above the highest value and under the lowest, such as for labels, or for words laid over the foot of the chart. Areas still reach the foot of the plot |

### fixedDomain

```ts
fixedDomain(min: number, max: number, unit?: string)
```

A scale from one number to another.

### steps

```ts
steps(field: string, thresholds: number[], paints: string[], options?)
```

Colours by value: below the first threshold is the first paint. With `of: 'max'` the thresholds are shares of the largest value.

| Option | Type | |
| --- | --- | --- |
| `of` | `'max'` | Thresholds are shares of the largest value |

### verticalFade

```ts
verticalFade(paint: string, top: number | { light: number; dark: number }, bottom: number | { light: number; dark: number })
```

A paint that fades from top to bottom. An opacity is a number, or `{ light, dark }`.

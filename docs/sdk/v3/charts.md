# Charts

Status: lab contract and SDK (HAK-228). The host does not draw charts yet; scales and geometry are HAK-229, axes and
descriptions HAK-230. Until then a chart renders as Unavailable. The design is Widget Framework doc 17.

A chart is one leaf. It binds bounded lists as `sources`, declares the `scales` every mark shares, and lists `marks` in
paint order. There is no second grammar: `sparkline` and `lineChart` expand into the same JSON.

```ts
import { chart, fit, historyInput, plot, verticalFade, widget, windowTime } from '@haku/sdk/v3'

const indoor = historyInput('indoor', 'history.sample.v1', { window: '6h', resolution: 'raw', maxItems: 72 })

const temperature = chart({
  sources: { a: indoor.series }, scales: { x: windowTime(), y: fit('°C') },
  paints: { wash: verticalFade('accent', 0.5, 0) }, summary: 'extrema',
}, plot.area('a', 'at', 'value', { paint: 'wash', baseline: 'plotMin', gaps: 'break' }),
   plot.line('a', 'at', 'value', { paint: 'accent', gaps: 'break' }),
   plot.rule(24, 'secondary', '24 °C'))

export default widget('demo.temperature', '1.0.0', 'Temperature', [indoor], { '2x2': temperature })
```

## History inputs

`historyInput(alias, capability, request)` declares one of the history capabilities in [history.md](history.md) and
what the widget needs from it: `window` (6h, 24h, 7d or localDay), `resolution` and `maxItems`. `series` is the bound
list. Every series on a shared time axis must request the same window.

## Scales

| Builder | Scale | Notes |
| -- | -- | -- |
| `windowTime()` | time across the requested window | x only. Fields must be history instants: `at`, `start` or `end`. |
| `fit(unit?)` | linear, observed extrema and rules padded outward | No implicit zero. |
| `zeroBased(unit?)` | linear that always includes zero | For bars and signed values. |
| `fixedDomain(min, max, unit?)` | linear, fixed | Values outside are clipped and reported. |
| `band(field, count)` | zero-based integer cells | For grids such as a contribution heatmap. |
| `steps(field, thresholds, paints)` | color bins with inclusive lower edges | One more paint than thresholds. |

## Marks

| Mark | Draws | Rules |
| -- | -- | -- |
| `plot.line` | a series, `curve` linear or stepAfter, `pattern` solid, dash or dot | A nullable y needs `gaps: 'break'`. |
| `plot.area` | a filled series to `baseline` (`plotMin` or a value) | As line. Each run closes separately. |
| `plot.point` | one dot per item | |
| `plot.bar` | a bucket from `x` to `x2` with height `y` from `baseline` | An unknown value leaves a gap. `currentPaint` marks the current bucket. |
| `plot.interval` | spans of a state timeline, optionally `where` a field equals a value | State history only. An open last end needs `openEnd: 'asOf'`. |
| `plot.rect` | band cells colored by the color scale | Needs band x and y and a steps color scale. |
| `plot.rule` | a horizontal threshold at a value or at `plot.max`/`plot.min` of a field | |
| `plot.label` | the min, max or latest value of a field | |

Paints are system paints, palette colors or chart gradients. A chart gradient's coordinates are plot fractions: `[0,0]`
is the plot's top-left and `[1,1]` its bottom-right.

## What validation catches

Fields are checked against the bound list's item schema even when the list is empty: a typo, a meter bound as a series,
a plain string used as time, a nullable value without a gap policy, a `where` value outside the field's enum, a band
mark placed by another field, an axis without a scale, or two series on one time axis asking for different windows.
Chart work is charged to the same scene budget at the requested `maxItems`: a line costs one segment per item (two when
stepped, plus one per item for an area's closing), while points, bars, intervals and cells cost one mark per item.

`summary` names the generic formatter that will state the chart in words: `latest`, `extrema`, `compare`, `sum` or
`transitions`.

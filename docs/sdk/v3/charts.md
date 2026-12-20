# Charts

Status: lab contract, SDK, drawing, axes and descriptions (HAK-228 to HAK-230). The design is Widget Framework doc 17.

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
list. Every series on a shared time axis must request the same window. With a fourth argument `{ multiple: { max } }` it binds several resources and `series` is
`{ ref: '<alias>.entries', each: <list> }`: one line per entry, painted with `paint: 'entry'` ([list inputs](list-inputs.md#charts)).

## Scales

| Builder | Scale | Notes |
| -- | -- | -- |
| `windowTime()` | time across the requested window | x only. Fields must be history instants: `at`, `start` or `end`. |
| `itemsTime()` | time from the first to the last instant drawn | x only. For forecast lists: fields `time`, `at`, `start` or `end`, in UTC or with an offset. Any list, history or not. `itemsTime({ padding: 'halfStep' })` reaches half an item step past each end, so points sit mid-column (HAK-458); a window scale can't be padded (`SCALE_PADDING`). |
| `fit(unit?)` | linear, observed extrema and rules padded outward | No implicit zero. |
| `zeroBased(unit?)` | linear that always includes zero | For bars and signed values. |
| `fixedDomain(min, max, unit?)` | linear, fixed | Values outside are clipped and reported. |
| `band(field, count)` | zero-based integer cells | For grids such as a contribution heatmap. |
| `steps(field, thresholds, paints)` | color bins with inclusive lower edges | One more paint than thresholds. |

## Marks

| Mark | Draws | Rules |
| -- | -- | -- |
| `plot.line` | a series, `curve` linear, stepAfter or monotone (a smooth curve that never overshoots a value, HAK-458), `pattern` solid, dash or dot | A nullable y needs `gaps: 'break'`. |
| `plot.area` | a filled series to `baseline` (`plotMin` or a value) | As line. Each run closes separately. |
| `plot.point` | one dot per item | |
| `plot.bar` | a bucket from `x` to `x2` with height `y` from `baseline` | An unknown value leaves a gap. `currentPaint` marks the current bucket. `opacity` (0.1–1) dims the other bars, for example `'secondary'` at 0.4. A non-zero bucket is at least 1 px tall, the current one at least 2 px. |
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

## How the host draws

The chart fills its box and draws once the box is measured (`packages/renderer-react/src/v3/chart-geometry.ts`).

- Time: `x = W × (t − start) / (end − start)` on instants across the requested window, never on item index.
- Linear: `y = H × (max − v) / (max − min)`. `fit` takes every series and numeric rule on the axis, picks the smallest
  1, 2 or 5 × 10^k step of at least span / 4 (never finer than `resolution`) and moves each edge out to the next step
  multiple; an edge already on a step moves out a whole step. A constant `c` spans `c ± resolution` (1 when undeclared).
  An all-null series keeps a finite empty domain.
- `fit(unit, { minSpan })` (HAK-462): a fit narrower than `minSpan` widens to it, centred on the data's middle, before
  the step and edges. Use it where the values sit close together, such as a day's temperatures: `minSpan: 10` keeps a
  1° wobble small instead of filling the plot.
- Lines and areas break at nulls and at any gap span between neighbours. A lone sample is a dot; a single-point area
  draws nothing. `stepAfter` holds each value until the next instant. Each area run closes to its own baseline.
- Bars use their real bucket edges clipped to the window; an unknown delta leaves a gap. Only the last bucket, when it
  is partial or contains now, takes `currentPaint`.
- Intervals keep their true widths. An open last interval ends at `min(asOf, now, window end)`.
- Band cells share snapped edges. Color bins use inclusive lower edges.
- A fixed domain clips values and counts them (`data-clipped`). A rule outside it sits on the edge with an off-scale cue.
- A malformed history report, or one whose unit differs from the y scale's, fails the chart's tile only. An unavailable
  source draws an Unavailable chart; an empty complete window draws an empty plot.

## Text beside a chart

A chart is ordinary content: put it in a stack with text, and give it overlays for corner labels. Give it a `bleed` to run
the plot to the tile edges while its text stays at the inset (see [Spacing and type](README.md#spacing-and-type)). A history input also offers the host's summary of the checked
report to text: `room.summary.latest`, `room.summary.min`, `room.summary.max` (samples) and `room.summary.total` (the known
delta subtotal), each null where the kind has none, plus report fields such as `room.field('unit')`. The numbers always
agree with what the chart draws. See [Indoor glance](../../../examples/widget-v3/glance.ts).

## Axes, legend and words

The host reserves the legend first, then the value axis, then the time axis, and gives the plot what is left. Text is
measured in the chart's own font (the label size, tabular figures).

- Time ticks come from a ladder of 15 and 30 minutes, 1, 2, 3, 6 and 12 hours, 1 and 2 days and weeks (Mondays), on
  the household zone's wall clock, so half-hour offsets and DST days land on local hours. The densest ladder whose
  labels do not collide wins; then just the window's two ends; then none. A repeated local time on a fall-back night
  carries its offset (`01:00 GMT-5`).
- Value ticks start at the fit step and coarsen by 2, 5 and 10 until labels clear each other. The top label carries the
  unit. Faint grid lines sit behind the marks.
- `legend: 'latest'` names each line series with its latest value and its pattern swatch, wrapping if needed.
- Rule labels sit above their line at the trailing edge, with an arrow when the rule is off scale. Label marks show
  their value.
- Unknown time is hatched when one report owns the time axis. A state timeline draws a lane for known time, so closed
  time differs from unknown time, and an open span ends with a cutoff line.
- An unavailable source shows "Unavailable", an empty complete window shows "No readings", and a stale report keeps
  its marks under "Updated HH:MM". The chart does not dim its own plot: a stale or unavailable required input fades the
  whole tile once (see L8 in the [v3 README](README.md)). The healthy, partial, stale, empty and unavailable states each
  look different.
- If the legend or a rule label cannot fit, the tile reports overflow. Axes only coarsen; they never overflow.

The description sits outside the SVG as the chart's accessible name, built from what the reports prove, for example
"Front door, last 6 hours, 2 confirmed openings, still open at 10:09, one hour unknown." It covers the source, range,
latest value and extrema (`extrema`), each series' latest (`compare`), the known subtotal and a partial period (`sum`),
confirmed openings and an ongoing state (`transitions`), unknown time, and staleness.

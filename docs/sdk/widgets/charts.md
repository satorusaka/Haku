# Charts

Status: lab contract, SDK, drawing, axes and descriptions (HAK-228 to HAK-230); category and range bars, tracks, corners,
emphasis, end dots, means, pills, future dots, parts of a whole and gauges (HAK-484 to HAK-486, P-HAK-18 Chart Widgets);
Owner settings in charts, a period the Owner picks, folded hour and weekday bands, dot cells, timeline lanes and charts
of a repeated entry (HAK-487, HAK-489).
The design is Widget Framework doc 17; the approved look is the Chart Widgets round 3 board.

A chart is one leaf. It binds bounded lists as `sources`, declares the `scales` every mark shares, and lists `marks` in
paint order. There is no second grammar: `sparkline` and `lineChart` expand into the same JSON.

```ts
import { chart, fit, historyInput, plot, verticalFade, widget, windowTime } from 'haku-sdk/widgets'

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
what the widget needs from it: `window` (6h, 24h, 7d, or the local localDay, local7d, local14d and localMonth), `resolution` and `maxItems`. `series` is the bound
list. Every series on a shared time axis must request the same window. The window may be a choice setting whose
options are windows, so the Owner picks the period: see [Owner settings](#owner-settings). `{ footprints: { '4x4': request } }` (HAK-488) reads another
request at those sizes from the same binding, such as today by the hour at 4×2 and the month by the day at 4×4; each
layout's charts and summaries are checked against its own request, and hosts read the placed size's. With a fourth argument `{ multiple: { max } }` it binds several resources and `series` is
`{ ref: '<alias>.entries', each: <list> }`: one line per entry, painted with `paint: 'entry'` ([list inputs](list-inputs.md#charts)).

## Scales

| Builder | Scale | Notes |
| -- | -- | -- |
| `windowTime()` | time across the requested window | x only. Fields must be history instants: `at`, `start` or `end`. |
| `itemsTime()` | time from the first to the last instant drawn | x only. For forecast lists: fields `time`, `at`, `start` or `end`, in UTC or with an offset. Any list, history or not. `itemsTime({ padding: 'halfStep' })` reaches half an item step past each end, so points sit mid-column (HAK-458); a window scale can't be padded (`SCALE_PADDING`). |
| `fit(unit?)` | linear, observed extrema and rules padded outward | No implicit zero. |
| `zeroBased(unit?)` | linear that always includes zero | For bars and signed values. |
| `fixedDomain(min, max, unit?)` | linear, fixed | Values outside are clipped and reported. For a scale the Owner fixes, give `fit` or `zeroBased` the `fixed` option ([Owner settings](#owner-settings)). |
| `categories(field)` | one band per item, in list order, named by a text or number field | x only, bars only (HAK-484). Rooms by `entry.name`, days by a label. Like a string-valued x in Swift Charts. |
| `band(field, count)` | zero-based integer cells | For grids such as a contribution heatmap. |
| `hourOfDay(field)`, `weekday(field)` | a band that folds an instant onto the household's clock: 24 local hours, or 7 weekdays from Monday | For an hour × weekday heatmap of a week's hourly history. The field is a history instant such as `start`. With the axis shown, x names 00, 06, 12 and 18 and y each weekday's initial. |
| `steps(field, thresholds, paints, { of? })` | color bins with inclusive lower edges | One more paint than thresholds. `{ of: 'max' }`: thresholds are shares (0–1] of the largest value drawn, so levels follow the data. |

## Marks

| Mark | Draws | Rules |
| -- | -- | -- |
| `plot.line` | a series, `curve` linear, stepAfter or monotone (a smooth curve that never overshoots a value, HAK-458), `pattern` solid, dash or dot | A nullable y needs `gaps: 'break'`. |
| `plot.area` | a filled series to `baseline` (`plotMin` or a value) | As line. Each run closes separately. |
| `plot.point` | one dot per item | |
| `plot.bar` | a bucket from `x` to `x2` on time, or a band on `categories`, from `baseline` (0) to `y`, or from `y` to `y2` | See [Bars](#bars). An unknown value leaves a gap. A non-zero bucket is at least 1 px tall, the current one at least 2 px. |
| `plot.interval` | spans of a state timeline, optionally `where` a field equals a value | State history only. An open last end needs `openEnd: 'asOf'`. `emphasis: 'current'` gives the ongoing span the full paint and earlier spans its muted mix; `cornerRadius` (pixels or `'capsule'`) rounds the spans and the lane, and a capsule span is never narrower than the lane is tall. |
| `plot.rect` | band cells colored by the color scale | Needs band x and y and a steps color scale. `shape: 'dot'` draws each cell as a dot centred in it: the lowest step is a faint pin, each step up a larger and stronger dot. |
| `plot.rule` | a horizontal threshold at a value or at `plot.max`/`plot.min`/`plot.mean` of a field | `{value}` in the label is the rule's value: `'{value} AVG'` reads "10.8 AVG". `{ align: 'start' }` puts the label at the leading edge. Drawn as a fine dashed line. Keep to one per chart. |
| `plot.now` | an upright line at the time now (HAK-837) | Needs a time scale, and is drawn only while now is on it. It gives way to labels in its path. |
| `plot.label` | the min, max or latest value of a field | `{ unit: '°', digits: 0 }` says how the number reads (HAK-837) |
| `plot.parts` | each item's `value` as a part of the whole, `shape: 'bar'` (a split bar) or `'ring'` (a donut) | See [Parts of a whole](#parts-of-a-whole). |

`plot.line(…, { nowDot: true, past: 'faint' })` (HAK-837) is for a line that runs past now, such as a day's forecast: a dot
sits on the line at now, and the part before now is faint.

`plot.line(…, { endDot: true })` (HAK-485) puts a dot with a soft halo on the line's latest point. The plot stops 8 px
short of its right edge (and of a bled edge's inset) so the halo stays inside the tile; the dot is drawn above the clip.

## Bars

```ts
plot.bar('e', { x: 'start', x2: 'end', y: 'delta', paint: 'accent', cornerRadius: 'capsule', width: { ratio: 0.62 }, emphasis: 'current', future: 'dots' })
plot.bar('d', { x: 'start', x2: 'end', y: 'min.value', y2: 'max.value', paint: 'accent', width: 14, cornerRadius: 'capsule', track: true, emphasis: 'current' })
plot.bar('r', { x: 'entry.name', y: 'value', baseline: 18, paint: 'accent', width: 30, cornerRadius: 4, emphasis: { atLeast: 25.5 }, dividers: true })
```

| Option | Does | Rules |
| -- | -- | -- |
| `x2` | the bucket's end on a time scale | Required on time (`BAR_EXTENT`), refused on categories: a category bar fills its band. |
| `y2` | a range bar from `y` to `y2`, such as a day's low to high from envelope buckets (`min.value`, `max.value`) | Not with `baseline` (`BAR_EXTENT`). |
| `baseline` | where a bar without `y2` starts | 0 when left out; it is always in the fitted domain. `'plotMin'`: the foot of the plot, so a level such as CO₂ rises from its fitted low and the scale needs no zero. |
| `width` | fixed pixels (`14`) or a ratio of the bucket or band (`{ ratio: 0.6 }`), centred | Time bars fill their bucket less a hairline; category bars take 0.6 of their band. |
| `cornerRadius` | a radius in pixels, or `'capsule'` for fully round ends | A capsule is never shorter than it is wide, so a small value is still a round dot: it grows away from its base (a range grows around its middle). |
| `squareBase` | keeps the corners at the baseline square | |
| `track` | a full-height track behind each bar, in the `track` paint, with the bar's corners | |
| `emphasis` | which bars carry the full paint; the rest take its muted mix | `'current'`: the bucket that is partial, holds now or reaches the end of a window that ends now, or on a category scale the last item. `{ atLeast: n }`: bars whose value (or high) reaches `n`, which may be a number setting (a limit). The paint must be solid (`INVALID_PAINT`). |
| `future` | `'dots'`: a faint dot at the baseline for each bucket still to come in the window, such as the hours left today | Time window scales only (`SCALE_KIND`); at most the report's `maxItems`. |
| `dividers` | dashed lines between neighbouring slots, as columns | |
| `track: { cut }` | the track, cut across with the bar at a value such as a goal (HAK-488): a true gap the tile shows through | A number or a number setting. |
| `currentDot` | a ringed dot on the current bar at a field's value, such as `last.value`: now within today's low and high (HAK-488) | |

**One colour per metric.** Past periods are not a second colour or plain opacity (which turns orange brown on a dark
tile): the host mixes the bar's own paint toward grey, `color-mix(in srgb, <paint> 24%, #55585f)` on dark and
`color-mix(in srgb, <paint> 32%, #e9e9e6)` on light (`mutedPaint` in `chart-geometry.ts`). `currentPaint` and `opacity`
are gone; use `paint` with `emphasis`.

**Labels.** `axes: ['x']` on a category scale names each band under it, thinning to every second or third label,
counted back from the last, if they collide. Bars of a day or longer on a time scale name each bar by the day it ends
on (`Sat 12`, then `Sat`, then `S`, whichever fits); shorter buckets take the time ladder. `currentLabel: 'pill'` (HAK-485)
puts the current period's or item's label in a filled pill in the first solid mark's paint: the current bucket (its day,
or its clock time), now on a time chart without one, or the last category. Tick labels it would cover give way. It needs
a time or category x axis (`AXIS_MISSING`). With short weekday labels the bar that holds now reads "today" (HAK-488).
More day bars than labels fit, such as a month, show the date every seventh bar from the first and the last (1, 8, 15,
22, 29, 31), days still to come included. A window of a day or less reads in clock times, without its closing midnight.

## Parts of a whole

```ts
const meters = input('meters', 'sensor.number.v1', { multiple: { max: 6 } })
chart({ sources: { m: meters.entries }, scales: {}, summary: 'latest' },
  plot.parts('m', { value: 'value', paint: 'entry', shape: 'ring', center: { total: true, unit: 'kW' } }))
```

`plot.parts` (HAK-486) draws each item with a known, positive `value` as one part, in list order, with even gaps
(`gap`, 4 px). `shape: 'bar'` is one split bar across the plot (`thickness` 12 px, round ends); `'ring'` is a donut
(`thickness` 11 px) whose round-capped parts are shortened by their caps and half a gap at each end, so every gap reads
the same whatever the part sizes; a lone part is the whole ring. `center: { total: true, unit }` writes the total in the
ring's middle; without `unit` it takes the parts' own `unit` when they all share one (HAK-490). `paint: 'entry'` paints each part in its list entry's colour (`entry.color`), or the palette by position
for a list without entries; any other paint paints them all. A legend is ordinary layout: repeat over the entries. Like
Swift Charts' `SectorMark` with an inner radius and angular inset, or a stacked `BarMark`. Each part costs one mark, the
total one more.

## Gauges

A gauge is one value against a range, so it is a scene, not a chart: `gauge(value, options)` (HAK-486, `haku-sdk/widgets`)
builds it from ordinary arcs, rects and repeats, like SwiftUI's `Gauge` with its circular and linear capacity styles.

```ts
gauge(level.field('value'), { in: [0, 100], style: 'arc', center: { digits: 0 } })      // ¾ arc, the number inside
gauge(level.field('value'), { in: [0, 100], style: 'half', labels: ['0', '100'] })      // half arc, ends labelled
gauge(level.field('value'), { in: [0, 100], style: 'ticks', count: 48 })               // a tick meter across the width
```

`style` is `ring` (from twelve o'clock), `arc` (¾, open at the bottom), `half` or `ticks`. The track always runs the
whole arc or row in the `track` paint and the value is drawn over it from the same start with round caps, gliding when
it changes; it is never only the empty part. A tick meter fills the width it is given with `count` thin ticks (2–96,
`thickness` px wide) and lights those below the value's share, rounded to the nearest tick. `paint`, `track`,
`thickness`, `unit`, `fallback` and `equivalent` (the value by default) are as for any scene.

Either end of `in` may be a number setting, such as the Owner's Min and Max (HAK-490), and `labels` may name numbers as
well as words (`labels: range` prints the range's ends, in the mono face). A gauge in a `tone(…)` paints its `accent` in
the tone's colour. The built-in `haku.gauge` (`examples/widgets/gauge.ts`) draws all four styles with a neutral grey
track from its palette.

## Chart built-ins (HAK-490)

`haku.gauge` (one `sensor.number.v1`: 1×1 ring, 2×1 and 4×1 ring or tick meter by its Style setting, 2×2 ¾ arc, 4×2 half
gauge), `haku.parts` (a list of numbers: 4×2 split bar with the total and a two-column legend, 2×2 donut),
`haku.category-bars` (a list: 4×2 rows sorted by the Owner's order, red under the Low limit, "1 low" in the heading) and
`haku.columns` (a list: 4×2 columns between dashed dividers, the reading on each bar, the highest or those at or over the
limit in full colour) are generic by data shape. Their Owner settings are a name, an icon, the widget's colour
(`colorSetting`, see [Owner settings](#owner-settings); the parts take each entry's colour), and the scale and limits
where they apply.

Paints are system paints, palette colors or chart gradients. A chart gradient's coordinates are plot fractions: `[0,0]`
is the plot's top-left and `[1,1]` its bottom-right.

## Owner settings

Built-ins are generic by data shape; the Owner tunes them with settings (P-HAK-18). A chart reads them where it takes a
number or a switch, so one chart follows the Owner's limit, goal or scale without a second copy.

```ts
const settings = {
  color: colorSetting('Colour', 'teal'),
  period: choiceSetting('Period', '6h', [{ value: '6h', label: '6 h' }, { value: '24h', label: '24 h' }]),
  limit: numberSetting('Limit', 1000, -100000, 100000, 0.1),
  fixedScale: toggleSetting('Fixed scale', false),
  scaleMin: numberSetting('Scale low', 0, -100000, 100000, 0.1),
  scaleMax: numberSetting('Scale high', 40, -100000, 100000, 0.1),
}
const sensor = historyInput('sensor', 'history.sample.v1', { window: setting(settings, 'period'), resolution: 'raw', maxItems: 288 })
fit(undefined, { fixed: { when: setting(settings, 'fixedScale'), min: setting(settings, 'scaleMin'), max: setting(settings, 'scaleMax') } })
plot.rule(setting(settings, 'limit'), 'accent', '{value}')
plot.bar('s', { …, paint: 'accent', track: { cut: setting(settings, 'limit') }, emphasis: { atLeast: setting(settings, 'limit') } })
```

- **Colour.** `colorSetting(label, initial)` (setting kind `color`): `key` follows the household's key colour, or one of
  the categorical colours (`amber`, `blue`, `red`, `green`, `purple`, `teal`, `pink`, `grey`). The host paints the
  widget's accent with it, so `accent` marks, fades, muted past bars, pills and accent text all follow; no layout reads
  it, and a chart's paints never name a setting. Studio offers Household and the eight colours. At most one per package
  (`COLOR_SETTING`); tinted appearance still turns it into the key colour. A `tone` modifier inside the widget recolours
  `accent` for its subtree, as a change chip does.
- **Period.** A history request's `window` may be `setting(settings, key)` naming a choice setting whose options are all
  history windows (`HISTORY_WINDOW` otherwise), also in a request by size. Hosts read with `historyRequestFor(input, {
  footprint, settings, declared })`, which takes the placed size's request and the Owner's window; every option shares
  the resolution and `maxItems`, so size them for the longest. Two series on one time axis must name the same setting. A
  caption can name the period with one text per option under `when`.
- **Limit, goal and scale.** `{ ref: '$settings.<key>' }` (`setting(settings, key)`) may stand for a rule's value,
  `emphasis: { atLeast }` and `track: { cut }` (number settings), and a linear scale's `fixed: { when, min, max }` (a
  toggle setting and two numbers or number settings), which replaces the authored domain while the toggle is on and the
  range increases. A missing or mistyped setting fails validation (`FIELD_MISSING`, `FIELD_TYPE`). The host reads the
  values before it draws (`chartWithSettings`); an unread number draws nothing it sets: no rule, no cut, nothing muted.

## Charts of a repeated entry

Inside a repeat over a history list input's entries, a chart may draw the repeated entry's own list:
`sources: { s: { ref: '$item.intervals' } }` (HAK-489). It is checked and drawn as that input's history, so a list of
state histories becomes one lane per entry, each with its own text beside it, as in
[Timeline](../../../examples/widgets/timeline.ts). Give such a chart a fixed height and `frame({ width: 'fill' })` to
span its row.

## What validation catches

Fields are checked against the bound list's item schema even when the list is empty: a typo, a meter bound as a series,
a plain string used as time, a nullable value without a gap policy, a `where` value outside the field's enum, a band
mark placed by another field, an axis without a scale, or two series on one time axis asking for different windows.
Chart work is charged to the same scene budget at the requested `maxItems`: a line costs one segment per item (two when
stepped, plus one per item for an area's closing), while points, bars, intervals and cells cost one mark per item. A
bar's track, divider and future dot each cost one more mark per item, an end dot two marks, a part one mark (the total
one more), and a current-label pill two.

A history input's summary also gives `summary.mean` (the average known reading or bucket, as `plot.mean` draws it), the
latest bucket's `summary.lastTotal`, `summary.lastMin` and `summary.lastMax`, and, for state history, `summary.openings`,
`summary.ongoing` and `summary.since` (when the ongoing span began), each null where the kind has none
([history](history.md#windows)).

`summary` names the generic formatter that will state the chart in words: `latest`, `extrema`, `compare`, `sum` or
`transitions`.

## How the host draws

The chart fills its box and draws once the box is measured (`packages/renderer-react/src/widgets/chart-geometry.ts`).

- Time: `x = W × (t − start) / (end − start)` on instants across the requested window, never on item index.
- Linear: `y = H × (max − v) / (max − min)`. `fit` takes every series and numeric rule on the axis, picks the smallest
  1, 2 or 5 × 10^k step of at least span / 4 (never finer than `resolution`) and moves each edge out to the next step
  multiple; an edge already on a step moves out a whole step. A constant `c` spans `c ± resolution` (1 when undeclared).
  An all-null series keeps a finite empty domain.
- `fit(unit, { room: { top: 18, bottom: 34 } })` (HAK-837), also on `zeroBased`: keeps that many pixels above and below
  the values free, for labels at the peaks or a row of hours over the chart's foot. An area still fills down to the foot.
  On a small plot the room shrinks to at most two thirds of its height.
- `fit(unit, { minSpan })` (HAK-462): a fit narrower than `minSpan` widens to it, centred on the data's middle, before
  the step and edges. Use it where the values sit close together, such as a day's temperatures: `minSpan: 10` keeps a
  1° wobble small instead of filling the plot.
- Lines and areas break at nulls and at any gap span between neighbours. A lone sample is a dot; a single-point area
  draws nothing. `stepAfter` holds each value until the next instant. Each area run closes to its own baseline.
- Bars use their real bucket edges clipped to the window, or their band on a category scale; an unknown value leaves a
  gap. Only the last bucket, when it is partial, contains now or reaches the end of a window that ends now, is current.
- Intervals keep their true widths. An open last interval ends at `min(asOf, now, window end)`.
- Band cells share snapped edges. Color bins use inclusive lower edges.
- A line or dot at the plot's highest or lowest value keeps its full ink: the clip opens above and below by its reach.
- A line on a chart bled to the tile's bottom edge rests a little above that edge at the minimum of a fixed, zero-based or
  unpadded scale, so the tile never cuts it. The area under it still reaches the edge.
- A fixed domain clips values and counts them (`data-clipped`). A rule outside it sits on the edge with an off-scale cue.
- A malformed history report, or one whose unit differs from the y scale's, fails the chart's tile only. An unavailable
  source draws an Unavailable chart; an empty complete window draws an empty plot.

## Text beside a chart

A chart is ordinary content: put it in a stack with text, and give it overlays for corner labels. Give it a `bleed` to run
the plot to the tile edges while its text stays at the inset (see [Spacing and type](README.md#spacing-and-type)). A history input also offers the host's summary of the checked
report to text: `room.summary.latest`, `room.summary.min`, `room.summary.max` (samples) and `room.summary.total` (the known
delta subtotal), each null where the kind has none, plus report fields such as `room.field('unit')`. With `compare:
'previous'` in the request (HAK-485), `room.summary.previous`, `room.summary.change` and `room.summary.changePercent` state
the value against the previous period up to the same point, for a delta chip such as "−8 % vs yesterday" (see
[history](history.md#the-previous-period) and [Energy today](../../../examples/widgets/energy.ts)). `value(…, {
magnitude: true })` shows a number without its sign, for a chip whose arrow already says up or down (HAK-488; see
[Usage bars](../../../examples/widgets/usage-bars.ts)). The numbers always agree with what the chart draws. See [Indoor glance](../../../examples/widgets/glance.ts).

## Axes, legend and words

The host reserves the legend first, then the value axis, then the time axis, and gives the plot what is left. Text is
measured in the chart's own font (the label size, tabular figures).

- Time ticks come from a ladder of 15 and 30 minutes, 1, 2, 3, 6 and 12 hours, 1 and 2 days and weeks (Mondays), on
  the household zone's wall clock, so half-hour offsets and DST days land on local hours. The densest ladder whose
  labels do not collide wins; then just the window's two ends; then none. A repeated local time on a fall-back night
  carries its offset (`01:00 GMT-5`).
- Chrome text (ticks, the pill, rule labels, the legend) is set like a caption: mono capitals at the label size
  (HAK-488). A rule's label is in the secondary ink.
- Value ticks start at the fit step and coarsen by 2, 5 and 10 until labels clear each other. The top label carries the
  unit. Faint grid lines sit behind the marks.
- `legend: 'latest'` names each line series with its latest value and its pattern swatch, wrapping if needed.
- Rule labels sit above their line at the trailing edge, with an arrow when the rule is off scale. Label marks show
  their value.
- Unknown time is hatched when one report owns the time axis. A state timeline draws a lane for known time, so closed
  time differs from unknown time, and an open span ends with a cutoff line.
- A chart of a plain list (category bars, parts) is described by what it lists: "Power now, Aircon 1.2 kW, Kitchen 0.62
  kW, total 1.82 kW." (at most eight items).
- An unavailable source shows "Unavailable", an empty complete window shows "No readings", and a stale report keeps
  its marks under "Updated HH:MM". The chart does not dim its own plot: a stale or unavailable required input fades the
  whole tile once (see L8 in the [README](README.md)). The healthy, partial, stale, empty and unavailable states each
  look different.
- If the legend or a rule label cannot fit, the tile reports overflow. Axes only coarsen; they never overflow.

The description sits outside the SVG as the chart's accessible name, built from what the reports prove, for example
"Front door, last 6 hours, 2 confirmed openings, still open at 10:09, one hour unknown." It covers the source, range,
latest value and extrema (`extrema`), each series' latest (`compare`), the known subtotal and a partial period (`sum`),
confirmed openings and an ongoing state (`transitions`), unknown time, and staleness.

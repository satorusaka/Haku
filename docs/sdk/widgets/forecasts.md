# Forecasts

Status: development (HAK-296, HAK-313). These pieces let a widget draw `weather.forecast.v1`: condition icons, equal columns
over a list, and charts over forecast times. The Full Page weather widgets ([Weather 1](../../../examples/widgets/weather-1.ts), [Weather 2](../../../examples/widgets/weather-2.ts), [Weather 3](../../../examples/widgets/weather-3.ts))
use all three.

## Condition icons

Authors name the condition, never the glyph. The host keeps one map, so every widget draws the same icon for the
same weather.

```ts
icon(weatherCondition(weather.field('condition')), undefined, 28)
```

The field must be a string whose values are all `weather.forecast.v1` conditions (`ICON_MAP` otherwise). A missing or
unknown condition draws nothing. The map is `weatherConditionIcons` in `@haku/contracts/widgets`.

## Columns

`columns(source, { limit, minWidth, gap?, item })` puts list items side by side in equal columns, earliest first. The
count follows the box width only: as many columns of at least `minWidth` (reference px, scaled by zoom) as fit, up to
`limit` (24 at most). Columns that don't fit are left off rather than summarised, so use it for sequences where later
items matter less, such as hourly forecasts. Use a [fitted list](fitted-lists.md) when every item counts. Columns
can't nest inside another list, a control style or a decoration (`NESTED_LIST`).

## Repeated items

`repeatList(source, { limit, axis?, gap?, justify?, fill?, ahead?, scale?, sort?, distinct?, count?, sum?, columns?, leading?, empty?, item })` is v2's Repeat
(HAK-313): the first `limit` items (24 at most) down a column, or across a row with `axis: 'horizontal'`;
`justify: 'between'` spreads them edge to edge. Unlike columns, the count is the author's, never the width's.

- `ahead: true` keeps only items whose day is after today in the household's zone, such as a daily forecast's days
  ahead. The items must carry a `time` field (`AHEAD_TIME`).
- `scale: { low, high }` names two numeric item fields. `list.low` and `list.high` (`$list.low`, `$list.high`) are the
  lowest low and highest high of the items shown, for a `span` bar (`SCALE_FIELD` otherwise).
- `leading` (such as a rule) sits before the items in the parent stack, and only while there are items. `empty` takes
  their place while there are none, such as "No daily forecast". Both read the scope outside the list.
- `fill: true` takes the parent's room and splits it into equal shares, one per item, with each item's content centred
  in its share, so the first and last rows are as tall as the middle ones (HAK-454).
- `separator` (such as `rule()`) sits between items only: never before the first or after the last. It reads the scope
  outside the list and is decoration.
- `fit: true` shows as many whole items as the room holds, up to `limit`, like SwiftUI's `ViewThatFits`; `list.low` and
  `list.high` then cover the items shown. Use it with `fill` for a day list that grows with its tile:
  `repeatList(daily, { limit: 10, ahead: true, fill: true, fit: true, separator: rule(), item })`.
- Across a row, `fill: true` stretches each item to the row's height, so an item that is a filling stack (`fill: true`)
  takes it all, such as a column with its bar over its name; a drawn separator runs the row's height (HAK-490).
- `sort: { by, order }` orders the items by a numeric field before the limit (HAK-490): `'ascending'`, `'descending'`, or
  a choice setting whose value is one of those (any other value, such as `'none'`, keeps the list's order). Items without
  a number come after the rest, in their order (`SORT_FIELD` for a field that isn't numeric).
- `count: item => conditions` and `sum: field` summarise the whole list, not only the first `limit` (HAK-490):
  `list.count` is how many items match the conditions (every item without them), `list.total` and `list.mean` the sum
  and average of the numeric field (`SUM_FIELD` otherwise). The item callback and `leading` read them; pass `leading`
  as a function, `leading: list => text(…)`, to get them. A heading such as "1 low" or "avg 24.4°" is a leading row.
- `columns: n` (2–4) lays a vertical list out in `n` equal columns, row by row, 14 apart, such as a two-column legend
  (`REPEAT_COLUMNS` on a horizontal list).

`span(from, to, min, max)` draws v2's forecast bar: a pill from `from` to `to` on a faint track from `min` to `max`,
in the key colour (white on a painted tile). It draws an empty track while any of the four is unknown. It is 6 units thick; give it
a frame for another thickness, `modify(span(…), frame({ height: 10 }))`, as any bar or rule (HAK-456).

## Forecast formats

A value's `format` takes `hour` (the bare hour on the household's clock: 08, or 08 at 8 PM on a 12-hour clock),
`hourOfDay` (08:00, or 8 AM) and `weekday` (the short day name). `pad: 2` puts a figure space before a one-digit
number, so a column lines up on its last digit, as v2's pad.

## Weather now

Besides the condition, temperature, high, low and humidity, a report carries what the temperature feels like
(`feelsLike`, in `unit`), the wind (`windSpeed` in `windUnit`, which is `km/h`, `m/s`, `mph` or `kn`; `windBearing` in
degrees and `windDirection`, one of the eight compass points) and the UV index (`uvIndex`), each null where the source
has none (HAK-457). Home Assistant sends its weather entity's `apparent_temperature`, `wind_speed`, `wind_bearing` and
`uv_index`. Today's chance of rain is the first daily item's, `daily.0.precipitation`.

## Condition tint

`weatherTint(layout, condition)` paints the tile in the host's colour for the condition, from v2's Weather colours
board (`weatherConditionColors`), and a slate while there is none. The tile draws white text, and the key colour
(a painted value, a span bar) turns white, as on v2's tinted tiles. Weather, Hourly, Daily and Forecast use it at
every size.

## Charts over forecast times

`itemsTime()` is a time scale from the first to the last instant any mark draws, so a forecast fills the plot. See
[Charts](charts.md). To sit a curve over hour columns, pad the scale by half a step, `itemsTime({ padding: 'halfStep' })`:
each point then lands on its column's centre, as Swift Charts' plot-dimension padding. `curve: 'monotone'` smooths the
line without inventing a peak between two hours (HAK-458).

## Gaps

- The curve lines up with the columns only when the forecast has as many hours as columns are shown.

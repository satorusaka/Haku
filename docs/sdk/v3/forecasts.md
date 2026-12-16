# Forecasts

Status: development (HAK-296). Three pieces let a v3 widget draw `weather.forecast.v1`: condition icons, equal columns
over a list, and charts over forecast times. The [Weather station](../../../examples/widget-v3/weather-station.ts)
page widget uses all three.

## Condition icons

Authors name the condition, never the glyph. The host keeps one map, so every widget draws the same icon for the
same weather.

```ts
icon(weatherCondition(weather.field('condition')), undefined, 28)
```

The field must be a string whose values are all `weather.forecast.v1` conditions (`ICON_MAP` otherwise). A missing or
unknown condition draws nothing. The map is `weatherConditionIcons` in `@haku/contracts/v3`.

## Columns

`columns(source, { limit, minWidth, gap?, item })` puts list items side by side in equal columns, earliest first. The
count follows the box width only: as many columns of at least `minWidth` (reference px, scaled by zoom) as fit, up to
`limit` (24 at most). Columns that don't fit are left off rather than summarised, so use it for sequences where later
items matter less, such as hourly forecasts. Use a [fitted list](fitted-lists.md) when every item counts. Columns
can't nest inside another list, a control style or a decoration (`NESTED_LIST`).

## Charts over forecast times

`itemsTime()` is a time scale from the first to the last instant any mark draws, so a forecast fills the plot. See
[Charts](charts.md). To sit a curve over twelve columns, place it in the middle track of a `[flex(1), flex(22), flex(1)]`
grid so its first and last points land on the first and last column centres.

## Gaps

- Refs can't index a list, so "tomorrow" (`daily[1]`) or "rain in the next hour" (`hourly[0]`) can't be shown on their own.
- The curve lines up with the columns only when the forecast has as many hours as columns are shown.

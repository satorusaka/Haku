---
title: Capabilities
description: The shapes of data and actions Haku knows.
---

A field marked * is always in the report. Leave the others out when the service has no value for them. When none of these fits, [define your own](../modules/capabilities.md).

## Sensors

### sensor.number.v1

A number with a unit, such as a temperature.

| Field | Holds |
| --- | --- |
| `value` * | number |
| `unit` | text |
| `digits` | whole number, 0 to 6 |
| `deviceClass` | text |

### sensor.state.v1

A state in words, such as Open. `label` is what a widget shows, and `active` whether it is worth noticing.

| Field | Holds |
| --- | --- |
| `state` * | text |
| `label` * | text |
| `active` * | true, false or null |
| `deviceClass` | text |

## Controls

### control.power.v1

Something to switch on and off. `members` is for a group.

| Field | Holds |
| --- | --- |
| `isOn` * | true or false |
| `members` | `{ total, on, items }` or null |

| Action | Takes |
| --- | --- |
| `setPower` | `isOn`: true or false |
| `setMemberPower` | `member`: text<br/>`isOn`: true or false |

### control.level.v1

A level from 0 to 100, such as a volume.

| Field | Holds |
| --- | --- |
| `level` * | whole number, 0 to 100 |
| `isOn` | true or false |
| `members` | `{ total, on, items }` or null |

| Action | Takes |
| --- | --- |
| `setLevel` | `level`: whole number, 0 to 100 |
| `setPower` | `isOn`: true or false |
| `setMemberPower` | `member`: text<br/>`isOn`: true or false |

### control.number.v1

A number to set, between limits the device reports.

| Field | Holds |
| --- | --- |
| `value` * | number |
| `min` * | number |
| `max` * | number |
| `step` * | number |
| `unit` | text or null |

| Action | Takes |
| --- | --- |
| `setValue` | `value`: number |

### control.mode.v1

One of a list of options. `icons` and `labels` are keyed by option.

| Field | Holds |
| --- | --- |
| `mode` * | text or null |
| `modes` * | up to 16 of text |
| `icons` | text for each key |
| `labels` | text for each key |

| Action | Takes |
| --- | --- |
| `setMode` | `mode`: text |

### control.press.v1

Something to run, such as a scene. It has nothing to report.

| Action | Takes |
| --- | --- |
| `press` | Nothing |

## Lights, fans and blinds

### light.control.v1

A light with all it can do: brightness, warmth and effects.

| Field | Holds |
| --- | --- |
| `isOn` * | true or false |
| `level` * | whole number, 0 to 100 |
| `warmth` * | `{ kelvin, min, max }` or null |
| `effect` * | text or null |
| `effects` * | up to 16 of text |
| `members` | `{ total, on, items }` or null |
| `supports` * | `{ level, warmth, effect }` |

| Action | Takes |
| --- | --- |
| `setPower` | `isOn`: true or false |
| `setLevel` | `level`: whole number, 0 to 100 |
| `setWarmth` | `kelvin`: whole number, 1,000 to 12,000 |
| `setEffect` | `effect`: text |
| `setMemberPower` | `member`: text<br/>`isOn`: true or false |

### light.power.v1

A light, switched or dimmed.

| Field | Holds |
| --- | --- |
| `isOn` * | true or false |
| `level` | whole number, 0 to 100 |

| Action | Takes |
| --- | --- |
| `setPower` | `isOn`: true or false |
| `setLevel` | `level`: whole number, 0 to 100 |

### light.warmth.v1

The colour temperature of a light, in kelvin.

| Field | Holds |
| --- | --- |
| `isOn` * | true or false |
| `kelvin` * | whole number, 1,000 to 12,000 or null |
| `min` * | whole number, 1,000 to 12,000 |
| `max` * | whole number, 1,000 to 12,000 |

| Action | Takes |
| --- | --- |
| `setWarmth` | `kelvin`: whole number, 1,000 to 12,000 |

### fan.control.v1

A fan with its speed, presets, swing and direction.

| Field | Holds |
| --- | --- |
| `isOn` * | true or false |
| `speed` * | whole number, 0 to 100 or null |
| `speedStep` | number, 1 to 100 |
| `preset` | text or null |
| `presets` | up to 16 of text |
| `oscillating` | true, false or null |
| `direction` | `forward`, `reverse` or null |
| `directions` | up to 2 of `forward`, `reverse` |
| `supports` * | `{ speed, preset, oscillate, direction }` |
| `members` | `{ total, on, items }` or null |

| Action | Takes |
| --- | --- |
| `setPower` | `isOn`: true or false |
| `setSpeed` | `speed`: whole number, 0 to 100 |
| `setPreset` | `preset`: text |
| `setOscillating` | `oscillating`: true or false |
| `setDirection` | `direction`: `forward`, `reverse` |
| `setMemberPower` | `member`: text<br/>`isOn`: true or false |

### cover.position.v1

Blinds, a garage door or a gate. `supports` says what it can do.

| Field | Holds |
| --- | --- |
| `state` * | `open`, `closed`, `opening`, `closing` |
| `position` * | whole number, 0 to 100 or null |
| `since` | text or null |
| `deviceClass` | text or null |
| `supports` * | `{ open, close, stop, position }` |

| Action | Takes |
| --- | --- |
| `open` | Nothing |
| `close` | Nothing |
| `stop` | Nothing |
| `setPosition` | `position`: whole number, 0 to 100 |

## Climate and media

### climate.control.v1

An air conditioner or a thermostat.

| Field | Holds |
| --- | --- |
| `isOn` * | true or false |
| `mode` | `off`, `heat`, `cool`, `heat_cool`, `auto`, `dry`, `fan_only` or null |
| `modes` | up to 8 of `off`, `heat`, `cool`, `heat_cool`, `auto`, `dry`, `fan_only` |
| `action` | `off`, `heating`, `cooling`, `drying`, `idle`, `fan`, `preheating`, `defrosting` or null |
| `current` | number, -100 to 200 or null |
| `target` | number, -100 to 200 or null |
| `unit` * | text |
| `min` * | number, -100 to 200 |
| `max` * | number, -100 to 200 |
| `step` * | number, 0.01 to 10 |
| `fanMode` | text or null |
| `fanModes` | up to 12 of text |
| `swing` | text or null |
| `swingModes` | up to 12 of text |
| `swingHorizontal` | text or null |
| `swingHorizontalModes` | up to 12 of text |

| Action | Takes |
| --- | --- |
| `setPower` | `isOn`: true or false |
| `setTarget` | `target`: number, -100 to 200 |
| `setMode` | `mode`: `off`, `heat`, `cool`, `heat_cool`, `auto`, `dry`, `fan_only` |
| `setFanMode` | `fanMode`: text |
| `setSwing` | `swing`: text |
| `setSwingHorizontal` | `swingHorizontal`: text |

### media.playback.v1

What is playing, and its controls.

| Field | Holds |
| --- | --- |
| `state` * | `playing`, `paused`, `idle` |
| `isOn` | true or false |
| `title` | text or null |
| `artist` | text or null |
| `album` | text or null |
| `source` | text or null |
| `sources` | up to 16 of text |
| `app` | text or null |
| `shuffle` | true, false or null |
| `repeat` | `off`, `all`, `one` or null |
| `repeatModes` | up to 3 of `off`, `all`, `one` |
| `artwork` | text or null |
| `duration` | number or null |
| `position` | number or null |
| `positionAt` | text or null |
| `volume` | whole number, 0 to 100 or null |
| `supports` * | `{ play, pause, next, previous, setVolume, setPower, seek, shuffle, repeat, source }` |

| Action | Takes |
| --- | --- |
| `play` | Nothing |
| `pause` | Nothing |
| `next` | Nothing |
| `previous` | Nothing |
| `setVolume` | `volume`: whole number, 0 to 100 |
| `setPower` | `isOn`: true or false |
| `seek` | `position`: number |
| `setShuffle` | `shuffle`: true or false |
| `setRepeat` | `repeat`: `off`, `all`, `one` |
| `setSource` | `source`: text |

## Weather and calendars

### weather.forecast.v1

The weather now, with the coming hours and days.

| Field | Holds |
| --- | --- |
| `location` | text or null |
| `timeZone` | text or null |
| `credit` | text or null |
| `condition` | `sunny`, `clear-night`, `partly-cloudy`, `cloudy`, `fog`, `rainy`, `pouring`, `lightning`, `lightning-rainy`, `snowy`, `snowy-rainy`, `hail`, `windy`, `exceptional` or null |
| `temperature` | number, -100 to 200 or null |
| `unit` * | `°C`, `°F` |
| `high` | number, -100 to 200 or null |
| `low` | number, -100 to 200 or null |
| `humidity` | number, 0 to 100 or null |
| `feelsLike` | number, -100 to 200 or null |
| `windSpeed` | number, 0 to 500 or null |
| `windUnit` | `km/h`, `m/s`, `mph`, `kn` or null |
| `windBearing` | number, 0 to 360 or null |
| `windDirection` | `N`, `NE`, `E`, `SE`, `S`, `SW`, `W`, `NW` or null |
| `uvIndex` | number, 0 to 30 or null |
| `rainAt` | text or null |
| `hourly` * | up to 12 of `{ time, condition, temperature, precipitation }` |
| `today` | up to 26 of `{ time, condition, temperature, precipitation }` |
| `daily` | up to 10 of `{ time, condition, high, low, precipitation }` |

### calendar.events.v1

What is next in a calendar.

| Field | Holds |
| --- | --- |
| `events` * | up to 40 of `{ title, start, end, allDay, calendar, calendarIndex, location }` |
| `calendars` | up to 8 of text |

### calendar.range.v1

Events between two dates. A widget reads it with [`calendarInput`](../widgets/time-and-weather.md#calendars), and a module answers it from [`calendar`](../modules/history-and-calendars.md).

| Field | Holds |
| --- | --- |
| `zone` * | text |
| `range` * | `{ start, end }` |
| `coverage` * | up to 8 of `{ start, end }` |
| `truncated` * | true or false |
| `maxItems` * | whole number, 1 to 80 |
| `asOf` * | text |
| `calendars` * | up to 400 of `{ name, holiday, color }` |
| `events` * | up to 80 of `{ id, title, start, end, allDay, location, calendarIndex, color }` |

## To-do lists

### tasks.list.v1

The tasks of a to-do list, in its order. `due` is a date, or a time with the household’s offset when `timed` is true. `open` counts every unfinished task, also those that don’t fit.

| Field | Holds |
| --- | --- |
| `items` * | up to 80 of `{ id, title, done, due, timed, doneAt }` |
| `open` * | whole number, 0 to 10,000 |

| Action | Takes |
| --- | --- |
| `setDone` | `item`: text<br/>`done`: true or false |

## History

### history.sample.v1

Readings at a moment. A widget reads history with [`historyInput`](../widgets/charts.md), and a module answers it from [`history`](../modules/history-and-calendars.md).

| Field | Holds |
| --- | --- |
| `kind` * | `sample` |
| `metric` * | text |
| `unit` * | text |
| `zone` * | text |
| `window` * | `{ start, end }` |
| `resolution` * | `raw`, `minute`, `hour`, `day` |
| `maxItems` * | whole number, 1 to 400 |
| `coverage` * | up to 48 of `{ start, end }` |
| `gaps` * | up to 48 of `{ start, end, reason }` |
| `asOf` * | text |
| `generatedAt` * | text |
| `freshUntil` * | text |
| `revision` * | text |
| `summary` | `{ latest, min, max, total, previous, change, changePercent, lastTotal, lastMin, lastMax, mean, openings, ongoing, since }` |
| `previous` | `{ window, latest, min, max, total }` |
| `samples` * | up to 400 of `{ at, value }` |

### history.envelope.v1

The lowest and highest in each period.

| Field | Holds |
| --- | --- |
| `kind` * | `envelope` |
| `metric` * | text |
| `unit` * | text |
| `zone` * | text |
| `window` * | `{ start, end }` |
| `resolution` * | `raw`, `minute`, `hour`, `day` |
| `maxItems` * | whole number, 1 to 64 |
| `coverage` * | up to 48 of `{ start, end }` |
| `gaps` * | up to 48 of `{ start, end, reason }` |
| `asOf` * | text |
| `generatedAt` * | text |
| `freshUntil` * | text |
| `revision` * | text |
| `summary` | `{ latest, min, max, total, previous, change, changePercent, lastTotal, lastMin, lastMax, mean, openings, ongoing, since }` |
| `previous` | `{ window, latest, min, max, total }` |
| `buckets` * | up to 64 of `{ start, end, first, last, min, max, count }` |

### history.delta.v1

How much was added in each period, such as energy used.

| Field | Holds |
| --- | --- |
| `kind` * | `delta` |
| `metric` * | text |
| `unit` * | text |
| `zone` * | text |
| `window` * | `{ start, end }` |
| `resolution` * | `raw`, `minute`, `hour`, `day` |
| `maxItems` * | whole number, 1 to 168 |
| `coverage` * | up to 48 of `{ start, end }` |
| `gaps` * | up to 48 of `{ start, end, reason }` |
| `asOf` * | text |
| `generatedAt` * | text |
| `freshUntil` * | text |
| `revision` * | text |
| `summary` | `{ latest, min, max, total, previous, change, changePercent, lastTotal, lastMin, lastMax, mean, openings, ongoing, since }` |
| `previous` | `{ window, latest, min, max, total }` |
| `buckets` * | up to 168 of `{ start, end, delta, partial, reset }` |

### history.state.v1

When something was open or on.

| Field | Holds |
| --- | --- |
| `kind` * | `state` |
| `metric` * | text |
| `unit` * | text |
| `zone` * | text |
| `window` * | `{ start, end }` |
| `resolution` * | `raw`, `minute`, `hour`, `day` |
| `maxItems` * | whole number, 1 to 200 |
| `coverage` * | up to 48 of `{ start, end }` |
| `gaps` * | up to 48 of `{ start, end, reason }` |
| `asOf` * | text |
| `generatedAt` * | text |
| `freshUntil` * | text |
| `revision` * | text |
| `summary` | `{ latest, min, max, total, previous, change, changePercent, lastTotal, lastMin, lastMax, mean, openings, ongoing, since }` |
| `previous` | `{ window, latest, min, max, total }` |
| `intervals` * | up to 200 of `{ start, end, state, carryIn }` |

## Haku itself

### haku.status.v1

Whether Haku itself is well.

| Field | Holds |
| --- | --- |
| `ok` * | true or false |
| `trouble` * | whole number |
| `headline` * | text |
| `detail` * | text |
| `ready` * | whole number |
| `integrations` * | whole number |
| `online` * | whole number |
| `displays` * | whole number |
| `updates` * | whole number |
| `version` * | text |
| `items` * | up to 32 of `{ icon, name, detail, state, word, since }` |

### haku.integrations.v1

The integrations and how they are.

| Field | Holds |
| --- | --- |
| `ready` * | whole number |
| `total` * | whole number |
| `down` * | whole number |
| `items` * | up to 32 of `{ icon, name, detail, state, word, since }` |

### haku.displays.v1

The displays and whether they are online.

| Field | Holds |
| --- | --- |
| `ready` * | whole number |
| `total` * | whole number |
| `down` * | whole number |
| `items` * | up to 32 of `{ icon, name, detail, state, word, since }` |

### haku.updates.v1

Whether an update is out.

| Field | Holds |
| --- | --- |
| `version` * | text |
| `latest` * | text or null |
| `haku` * | true or false |
| `fresh` * | true or false |
| `count` * | whole number |
| `checked` * | text or null |
| `headline` * | text |
| `note` * | text |
| `items` * | up to 32 of `{ icon, name, from, to, note }` |

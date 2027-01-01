---
title: Widget reference
description: The widget itself, its inputs, settings and tile.
---

## The widget

### widget

```ts
widget(key: string, release: string, title: string, inputs, layouts, settings?: Record<string, WidgetSetting>, palette?: Record<string, { light: string; dark: string; tinted?: 'key' }>, drawer?, slots?: Record<string, WidgetSlotDeclaration>, presents?: WidgetCoverPresentation[])
```

A widget: a key that starts with your extension's id, a version, a title, its inputs, and a layout for each size. A size is `4x2`, a range such as `4x2..6x3`, a list such as `4x2, 6x3, 8x3`, or `page`, which can name a size class and an orientation: `page/compact/portrait`.

### preview

```ts
preview(manifest: WidgetManifest, sample)
```

Made-up data for the catalog, `haku preview` and the loading skeleton. `at` is the moment it shows, in `zone`, and `footprints` gives one size its own.

### presets

```ts
presets(manifest: WidgetManifest, list: readonly WidgetPreset[])
```

Lists the widget again in Studio for one use, such as Batteries for a bar chart. Each preset has settings, and `suggest` puts matching resources first.

## Inputs

### input

```ts
input(alias: string, capability: string, options?)
```

Something the Owner picks for the widget: a resource with this capability. `optional` lets them leave it out. `multiple` lets them pick several, read as the list `entries`: each has the capability's fields and `entry` (`key`, `name`, `icon`, `color`, `index`, `availability`). `combine` also reads them as one, under `all`. `settings` names the widget's settings its module needs, such as a filter. The module then makes this widget's report in its `report` handler.

| Option | Type | |
| --- | --- | --- |
| `optional` | `boolean` | The widget also works without it |
| `multiple` | `{ max?: number; combine?: WidgetCombine }` | The Owner may pick several, at most `max` |
| `settings` | `readonly string[]` | The settings your module needs, by name. It answers for them in [`report`](../modules/capabilities.md#a-report-for-one-widget) |

### historyInput

```ts
historyInput(alias: string, capability, history: WidgetHistoryRequest, options?)
```

A resource's past, for a chart. `window` is how far back, `resolution` how fine and `maxItems` how many. `series` is the list to draw, and `summary` has numbers about it. `multiple` lets the Owner pick several, and `footprints` asks for something else at some sizes. With `compare: 'previous'` the summary also has the change since the period before.

| Option | Type | |
| --- | --- | --- |
| `multiple` | `{ max?: number }` | The Owner may pick several, at most `max` |
| `footprints` | `Partial<Record<string, WidgetHistoryRequest>>` | Another request at some sizes, such as `4x4` |

### calendarInput

```ts
calendarInput(alias: string, range: { span: 'month' | 'week' | 'upcoming' | 'days3' | 'twoMonths'; maxItems: number }, options?)
```

Calendar events between two dates. Without `required` the widget also works with no calendar. `multiple` lets the Owner pick several, and each event has its calendar's `color`.

| Option | Type | |
| --- | --- | --- |
| `required` | `boolean` | The Owner must pick one |
| `multiple` | `{ max?: number; combine?: WidgetCombine }` | The Owner may pick several, at most `max` |

## Settings

### setting

```ts
setting(settings, key)
```

The value of one of the widget's settings.

### textSetting

```ts
textSetting(label: string, initial: string, options?)
```

Text the Owner types. `multiline` takes line breaks, and `maxLength` is 512 unless you say, up to 4,096.

| Option | Type | |
| --- | --- | --- |
| `multiline` | `true` | Takes line breaks |
| `maxLength` | `number` | Longest text, up to 4,096. 512 unless you say |

### numberSetting

```ts
numberSetting(label: string, initial: number, min: number, max: number, step?: number)
```

A number from `min` to `max`, in steps.

### toggleSetting

```ts
toggleSetting(label: string, initial: boolean)
```

On or off.

### choiceSetting

```ts
choiceSetting(label: string, initial, options)
```

One of 2 to 64 options, all text or all numbers.

### listSetting

```ts
listSetting(label: string, options, extra)
```

Which options show, and in which order. `options` is an input's list, such as `control.field('modes')`, or a list of your own, which `offeredBy` can narrow to what the device has. An `initial` of null follows the device until the Owner changes it. `cards` names the two lists in Studio.

| Option | Type | |
| --- | --- | --- |
| `max` * | `number` | How many the Owner can show, at most 20 |
| `initial` | `readonly string[] \| null` | What it starts with. `null` follows the device |
| `offeredBy` | `WidgetRef` | A list from the device that narrows your own options |
| `cards` | `readonly [shown: string, hidden: string]` | What Studio calls the two lists |

### iconSetting

```ts
iconSetting(label: string, initial: IconName)
```

Any Material Symbol. Draw it with `icon(setting(settings, 'icon'))`.

### optionIconsSetting

```ts
optionIconsSetting(label: string, options, initial?: Record<string, IconName>)
```

An icon for each option of an input's list, for a choice's `owner.icons`.

### colorSetting

```ts
colorSetting(label?: string, initial?: 'key' | 'amber' | 'blue' | 'red' | 'green' | 'purple' | 'teal' | 'pink' | 'grey')
```

The widget's colour: `key` follows the household. Haku paints everything `accent` with it, so no layout reads it. One for each widget.

### backgroundSetting

```ts
backgroundSetting(label?: string, initial?: boolean)
```

Whether the tile has a background. Without one, the content sits on the page. One for each widget.

### hourCycleSetting

```ts
hourCycleSetting(label?: string, initial?: 'auto' | 'h23' | 'h12')
```

A 12 or 24-hour clock for this widget: `auto` follows the household. Haku applies it to every time the widget shows. One for each widget.

### photosSetting

```ts
photosSetting(label?: string)
```

Photos from a connected library. Haku plays them, and `photo()` reads the one to show. One for each widget.

## Conditions and state

### when

```ts
when(node: WidgetNode, ...conditions: WidgetPredicate[])
```

Shows a node only while every condition holds. The layout closes the space without it.

### among

```ts
among(field: WidgetRef, words: WidgetRef, options?)
```

A condition: `field` is one of the words in a text, usually one the Owner typed, such as bus services "858, 85".

| Option | Type | |
| --- | --- | --- |
| `not` | `true` | True when the word is not there |

### status

```ts
status(key: 'stale' | 'unavailable' | 'loading' | 'asOf' | 'message' | 'tone', input?: string)
```

Whether the data is `stale`, `unavailable` or `loading`, and `asOf`, when it was read. For one input, or without one for all the widget needs. `message` and `tone` are about the last failed command, such as "No reply".

### environment

```ts
environment(key: 'zoom' | 'dark')
```

The display's `zoom` (75 to 150), or whether it is `dark`.

### surface

```ts
surface(key: 'bare')
```

`bare` is true while the Owner has the tile's background off.

### backgroundTone

```ts
backgroundTone()
```

`light` or `dark`: what the widget is drawn on. Text follows it by itself, so this is for paints of your own.

## Values from Haku

### clock

The time and date where the household is, in its language and clock.

| Name | |
| --- | --- |
| `weekday` | Tue |
| `weekdayLong` | Tuesday |
| `day` | The day of the month |
| `month` | The month, 1 to 12 |
| `today` | Today, to compare a day with in a condition |
| `hourAngle` | The angle of the hour hand, 0 at 12 |
| `minute` | The minutes as a number |
| `minuteAngle` | The angle of the minute hand |
| `secondAngle` | For the angle of a group with `sweep: 'second'` |
| `now` | Now, to compare a time with in a condition |
| `shortTime` | The time, such as 10:42 or 3:42 pm |
| `hours` | The hour, such as 09 on a 24-hour clock or 9 on a 12-hour one |
| `minutes` | The minutes, 00 to 59 |
| `minuteOfDay` | Minutes since midnight |
| `words` | "Just after twenty to eleven". In English only, else the time |
| `wordsSentence` | "It’s just after twenty to eleven". In English only, else the time |
| `hour` | The hour as a number, 0 to 23 |
| `pm` | True from noon |
| `dayPeriod` | Such as am or pm. Show it with `h12` |
| `h12` | True on a 12-hour clock |
| `weekdayIndex` | Where today is in the household's week, from 0 |
| `dayPadded` | The day of the month, 01 to 31 |
| `dateWords` | "Tuesday, the fifteenth of December" |
| `dateWordsDay` | "Tuesday, the fifteenth" |
| `dateWordsMonth` | "of December". Empty in other languages |
| `daysInMonth` | How many days this month has |
| `week` | The seven days of this week, for a `fitList`. Each has the fields of `clockWeekDay` |
| `monthShort` | Dec |
| `monthLong` | December |
| `year` | The year |
| `weekNumber` | The ISO week |
| `weeksInYear` | How many ISO weeks this year has |
| `dayOfYear` | The day of the year, from 1 |
| `daysInYear` | 365 or 366 |

### clockWeekDay

```ts
clockWeekDay(index: 0 | 1 | 2 | 3 | 4 | 5 | 6)
```

One day of this week, from 0, the household's first weekday, to 6.

### sun

Sunrise and sunset at the household's location. Missing on days without one, so give a fallback.

| Name | |
| --- | --- |
| `nextRising` | When the sun next rises |
| `nextSetting` | When it next sets |
| `rising` | Today's sunrise, also after it has passed |
| `setting` | Today's sunset |
| `riseHour` | Today's sunrise as an hour, such as 6.97, to place it on a dial |
| `setHour` | Today's sunset as an hour |
| `riseTime` | Today's sunrise as text, such as 06:58 |
| `setTime` | Today's sunset as text |
| `daylight` | True between sunrise and sunset |
| `minutesToNext` | Minutes until it next rises or sets |
| `untilNext` | The same as text, such as "8 h 16 m" |

### photo

```ts
photo(field: 'image' | 'date' | 'place' | 'album')
```

The photo the widget's `photosSetting` shows now, or its date, place or album. Missing until there is one.

### backgroundPhoto

```ts
backgroundPhoto(field?: 'date' | 'place' | 'album')
```

The photo behind the page, for a caption over it: one field, or the whole photo to ask whether there is one.

### event

The event a cover shows for: its title, when it started, and the name of its source.

| Name | |
| --- | --- |
| `kind` | Which event, such as `calendar.starting` |
| `title` | Its title |
| `at` | When it started |
| `source` | The name of what it came from |

## Tiles

### capsule

```ts
capsule(root: WidgetNode, options?)
```

A tile with round ends, for one row or one column. A 1×1 becomes a circle.

| Option | Type | |
| --- | --- | --- |
| `artwork` | `{ image: WidgetRef; when?: WidgetPredicate[]; fill?: 'tint' \| 'image'; scrim?: WidgetPredicate[]; tap?: 'next' }` | Paints the tile from a picture, as `artwork` does |
| `surface` | `'brand'` | `brand` fills the tile with the key colour |
| `padding` | `number \| WidgetInset \| { vertical: number; start: number; end: number }` | The space around the content |
| `backdrop` | `WidgetNode` | Drawn under the content, to the edges of the tile |
| `background` | `WidgetPageBackground` | What is behind a page: its wallpaper, the plain theme, or a `shader` |
| `lit` | `WidgetLit` | Lights the tile, as `lit` does |
| `attention` | `WidgetPredicate[]` | Turns the tile amber, as `attention` does |
| `tint` | `{ map: 'weather'; value: WidgetRef }` | Paints the tile for the weather, as `weatherTint` does |
| `ambient` | `WidgetNode` | Drawn instead while nobody is using the display |
| `interactive` | `WidgetNode` | Drawn instead while someone is |

### lit

```ts
lit(layout, options)
```

Lights the tile in the key colour while `when` holds, or in the warmth of `tint`, in kelvin. While `mixed` holds it is half lit, for a group that is partly on.

| Option | Type | |
| --- | --- | --- |
| `when` * | `WidgetPredicate[]` | Lit while these hold |
| `mixed` | `WidgetPredicate[]` | Half lit while these hold |
| `tint` | `WidgetRef` | A colour temperature in kelvin |

### attention

```ts
attention(layout, when: WidgetPredicate[])
```

Turns the tile amber while the conditions hold, such as a garage door left open.

### artwork

```ts
artwork(layout, options)
```

Paints the tile in a picture's colour, or with `fill: 'image'` draws the picture itself. `scrim` shades only the bottom, behind a caption, while its conditions hold. `tap: 'next'` shows the next photo of a `photosSetting`.

| Option | Type | |
| --- | --- | --- |
| `image` * | `WidgetRef` | The picture |
| `when` | `WidgetPredicate[]` | Only while these hold |
| `fill` | `'tint' \| 'image'` | `tint` takes the picture's colour, `image` draws it over the tile |
| `scrim` | `WidgetPredicate[]` | Shades the bottom, for a caption, while these hold |
| `tap` | `'next'` | With `photosSetting`: a tap shows the next photo |

### weatherTint

```ts
weatherTint(layout, condition: WidgetRef)
```

Paints the tile in the colour of a weather condition.

## Pages and covers

### shader

```ts
shader(preset: 'meshGradient' | 'grainGradient' | 'warp' | 'dotOrbit', options?)
```

A moving background for a page. `colors` are up to four hex colours, `imageColors(field)` or `colorFrom(field)`. Without them it uses the key colour. Content on it draws in the dark theme.

| Option | Type | |
| --- | --- | --- |
| `colors` | `string[] \| WidgetShaderColors` | Up to four hex colours, or colours from a picture or field |
| `speed` | `number` | How fast it moves, 1 for normal |

### imageColors

```ts
imageColors(image: WidgetRef)
```

A shader's colours, taken from a picture such as a cover.

### colorFrom

```ts
colorFrom(value: WidgetRef, options?)
```

A shader's colours, made from one colour a field holds. `map: 'weather'` makes them from a weather condition.

| Option | Type | |
| --- | --- | --- |
| `map` | `'weather'` | The field is a weather condition |

### presents

```ts
presents(event: string, input: { alias: string })
```

Shows the widget as a cover when this event happens, and fills the input with the thing it is about.

### countdown

```ts
countdown(typography?: WidgetTypography)
```

When the cover closes: "Back to Home in 0:42". Draws nothing on a page.

### dismissCover

```ts
dismissCover(label: string, style?: WidgetNode)
```

A button that closes the cover. Draws nothing on a page.

## Complications

### defineComplication

```ts
defineComplication(definition: ComplicationDefinition)
```

A small reading that a page shows in a slot.

| Option | Type | |
| --- | --- | --- |
| `key` * | `string` | Its name in the package. It never changes |
| `release` * | `string` | Its version |
| `title` * | `string` | Its name in Studio |
| `shape` * | `'inline' \| 'text'` | `inline` is an icon and up to 24 characters. `text` is up to 16 characters, and a label if you give one |
| `content` * | `{ icon?: ComplicationIcon; text: Text; label?: Text; spoken: Text; short: Text }` | What it draws, what a screen reader says, and `short`, up to 10 characters for a small slot. `icon` is a Material Symbol, an icon setting or field, `weatherCondition(...)` or `iconWhen(...)` |
| `inputs` | `readonly { alias: string; capability: string; optional?: boolean; multiple?: WidgetMultipleInput }[]` | What it reads |
| `settings` | `Record<string, WidgetSetting>` | Its settings |
| `picks` | `readonly ({ name: string } & ComplicationPick)[]` | Items found in lists, each made with `pick` |
| `tap` | `{ action: WidgetAction; args?: Record<string, WidgetScalar> }` | What a tap sends. Displays don’t run it yet |
| `preview` | `Omit<WidgetPreviewDeclaration, 'footprints'>` | Made-up reports and settings that Studio shows it with |

### fmt

Formats a value in a complication's text, in the household's language and clock. `zone` gives the time elsewhere, such as `fmt.time(clock.now, { zone: 'Asia/Tokyo' })`.

| Name | |
| --- | --- |
| `time(value: WidgetRef, options?)` | "19:32" or "7:32 pm" |
| `weekday(value: WidgetRef, options?)` | Short weekday, such as "Tue" |
| `day(value: WidgetRef, options?)` | Day of the month, such as "15" |
| `month(value: WidgetRef, options?)` | Short month, such as "Dec" |
| `number(value: WidgetRef, digits?: 0 \\| 1 \\| 2 \\| WidgetRef)` | A number with this many decimals (0–2), or as many as a field such as `sensor.field('digits')` says |
| `until(value: WidgetRef, options?)` | The time left until an instant, such as "1 hr 5 mins", or only "1 hr" with `largest`. `zero` is for the last minute, such as "now" |
| `option(value: WidgetRef)` | The name of the option a choice setting has |
| `when(conditions: readonly WidgetPredicate[], then: WidgetTextPart \\| ComplicationText, otherwise?: WidgetTextPart \\| ComplicationText)` | `then` while every condition holds, else `otherwise`, or nothing |

#### fmt.time

| Option | Type | |
| --- | --- | --- |
| `zone` | `string \| WidgetRef` | The time there, such as `Asia/Tokyo` or a setting |

#### fmt.weekday

| Option | Type | |
| --- | --- | --- |
| `zone` | `string \| WidgetRef` | The day there |

#### fmt.day

| Option | Type | |
| --- | --- | --- |
| `zone` | `string \| WidgetRef` | The day there |

#### fmt.month

| Option | Type | |
| --- | --- | --- |
| `zone` | `string \| WidgetRef` | The month there |

#### fmt.until

| Option | Type | |
| --- | --- | --- |
| `style` | `'words' \| 'largest'` | `largest` keeps only the largest unit |
| `zero` | `string` | Said in the last minute, and after |

### concat

```ts
concat(...parts: WidgetTextPart[])
```

Joins text, references and formatted values in a complication.

### iconWhen

```ts
iconWhen(conditions: readonly WidgetPredicate[], then, otherwise?)
```

An icon that depends on data: `then` while every condition holds, else `otherwise`, or none.

### pick

```ts
pick(name: string, from: WidgetRef, where?: (item) => readonly WidgetPredicate[])
```

The first item of a list that meets every condition, such as the next event. Name it in the complication's `picks`, then read its fields with `item`, and how many items meet them with `count`.

### slot

```ts
slot(name: string, style?: (complication: ComplicationScope) => WidgetNode)
```

Where a page draws a complication. `style` draws it your way.

### slotDeclaration

```ts
slotDeclaration(accepts: ('inline' | 'text')[], options?)
```

What a page's slot takes: complications with these shapes, on one or two lines. Without `required` it may stay empty.

| Option | Type | |
| --- | --- | --- |
| `lines` | `1 \| 2` | How many lines its text may take |
| `required` | `boolean` | The page needs it filled |

## Types

The tables name these types from the SDK:

| Type | Is |
| --- | --- |
| `WidgetRef` | A reference, such as `sensor.field('value')` |
| `WidgetExpr` | Text, a number, true or false, or a reference |
| `WidgetNode` | A part of a layout: what `text`, `stack` and the others return |
| `Variant` | A layout with options, such as `{ padding: 'tight', root }` |
| `WidgetAction` | What a control sends, such as `lamp.action('setPower')` |
| `WidgetPredicate` | A [condition](../widgets/index.md#references), such as `{ field, equals: true }` |
| `WidgetSceneNumber` | A number, a reference, or [arithmetic](drawing.md#numbers) on them |
| `WidgetPolicy` | `{ send, feedback }`: `send` is `'release'` or `'continuous'`, `feedback` is `'confirmed'` or `'optimistic'` |
| `WidgetTypography` | [Type](../widgets/text-and-icons.md#text): `size`, `weight`, `family` and more |
| `WidgetTextLevel` | `'primary'`, `'secondary'` or `'tertiary'` |
| `WidgetInset` | A named padding, such as `'tight'` |
| `WidgetPageBackground` | `'page'`, `'theme'` or a `shader` |
| `WidgetScenePaint` | A [gradient](../widgets/drawing.md#gradients): `linear`, `radial` or `angular` |
| `WidgetChartPaint` | The same with plain numbers, as shares of the [chart's](charts.md) plot: `[0, 0]` is its top left and `[1, 1]` its bottom right |
| `IconName` | The name of a [Material Symbol](https://fonts.google.com/icons), such as `air` |

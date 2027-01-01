---
title: Layout reference
description: Stacks, text, lists, controls and the drawer.
---

## Layout

### stack

```ts
stack(options, ...children: WidgetNode[])
```

Children in a row or a column.

| Option | Type | |
| --- | --- | --- |
| `axis` * | `'horizontal' \| 'vertical'` | Down or across |
| `align` | `'start' \| 'center' \| 'end' \| 'stretch' \| 'baseline'` | Where the parts sit across the stack |
| `justify` | `'start' \| 'center' \| 'end' \| 'between'` | Where they sit along it |
| `gap` | `number` | The space between them |
| `fill` | `boolean` | Shares the room equally |

### row

```ts
row(...children: WidgetNode[])
```

A row with Haku's own spacing. `stack` has options.

### column

```ts
column(...children: WidgetNode[])
```

A column with Haku's own spacing. `stack` has options.

### baseline

```ts
baseline(...children: WidgetNode[])
```

A row whose texts sit on one line, whatever their size.

### grid

```ts
grid(columns: WidgetTrack[], rows: WidgetTrack[], cells: WidgetCell[], gap?: number)
```

Lines things up in rows and columns. Each track is `fixed`, `intrinsic` or `flex`.

### cell

```ts
cell(row: number, column: number, child: WidgetNode, rowSpan?: number, columnSpan?: number)
```

A node in a grid. Rows and columns count from 1.

### fixed

```ts
fixed(size: number)
```

A track of this many units.

### intrinsic

```ts
intrinsic()
```

A track as big as its content.

### flex

```ts
flex(weight?: number)
```

A track that takes a share of the room left.

### rule

```ts
rule(axis?: 'horizontal' | 'vertical')
```

A thin line between things.

## Modifiers

### modify

```ts
modify(node: WidgetNode, ...modifiers: WidgetModifier[])
```

Changes a node, one modifier after the other.

### padding

```ts
padding(inset: number | { horizontal:number; vertical:number })
```

Space around the node, the same on every side or different across and down.

### frame

```ts
frame(size: { width?:number | 'fill';height?:number | 'fill';maxWidth?:string } | 'fill')
```

A size in units, or `fill` for all the room there is. `maxWidth`, such as `50%`, is the most of its stack's width it takes.

### background

```ts
background(paint: 'primary' | 'accent' | 'surface' | 'accentWash')
```

A colour behind the node.

### clip

```ts
clip(radius: number | 'concentric')
```

Rounds the corners. `concentric` follows the corner of the tile, or of the node around it.

### bleed

```ts
bleed(sides?: WidgetBleedSides)
```

Reaches past the tile's padding to its edge. For pictures, charts and controls, not text.

### overlay

```ts
overlay(content: WidgetNode, anchor?: WidgetOverlayAnchor, inset?: number)
```

Draws something over a corner of the node, or just past its end with `trailingTop` and `trailingBottom`. It takes no space.

### over

```ts
over(content: WidgetNode, options?)
```

Draws something over the whole node, at its size, or larger with a negative `inset`. `each: 'line'` draws it over each line of the node's text instead, such as a line through the words, and a scene reads which one as `sceneLine`. `behind` draws it behind the node.

| Option | Type | |
| --- | --- | --- |
| `inset` | `number` | How far in from the edges. Negative reaches past them |
| `each` | `'line'` | Over each line of the text |
| `behind` | `true` | Behind the node |

### tone

```ts
tone(index: WidgetExpr, options?)
```

Paints the node and its accent text in a colour: a number from 0 to 7, or a calendar's such as `item.color`. `tinted: 'keep'` keeps it on tinted displays.

| Option | Type | |
| --- | --- | --- |
| `tinted` | `'keep'` | Keeps its colour on a Tinted tile |

### scaleToFill

```ts
scaleToFill(options?)
```

Grows the node, type included, until it fills its room. Draw it at its smallest size. `max` is 4 times unless you say. It goes last.

| Option | Type | |
| --- | --- | --- |
| `min` | `number` | The smallest it gets, such as 0.5 |
| `max` | `number` | The largest it gets |
| `align` | `'start' \| 'center' \| 'end'` | Where it sits across |
| `vertical` | `'start' \| 'center' \| 'end'` | Where it sits down |

### opensCover

```ts
opensCover(event: string, input: { alias:string })
```

Brings back a cover someone closed, when the node is tapped.

## When space is short

### alternatives

```ts
alternatives(...children: WidgetNode[])
```

Draws the first child that fits. Each must show the same required things.

### optional

```ts
optional(node: WidgetNode)
```

Drops the node whole when it doesn't fit.

### preferred

```ts
preferred(node: WidgetNode)
```

Drops the node whole when it doesn't fit, after the `optional` ones.

### layoutPriority

```ts
layoutPriority(value: number)
```

Which part of a row gets shorter first: the lowest, from -3 to 3. Text is 0 and a unit 1. Numbers, icons and controls never shrink.

### fixedSize

```ts
fixedSize()
```

Never lets the node shrink, for text that must show whole.

## Text and values

### text

```ts
text(text: WidgetExpr | WidgetTextJoin, role?: 'title' | 'name' | 'label' | 'body' | 'caption', typography?)
```

Text in a role, which sets its size and weight. `typography` changes them.

### label

```ts
label(expr: WidgetExpr)
```

Text in the `label` role: small and quiet.

### caption

```ts
caption(expr: WidgetExpr)
```

Text in the `caption` role: a small heading in capitals.

### value

```ts
value(value: WidgetExpr, options?)
```

A number, a time or a date, which rolls when it changes.

| Option | Type | |
| --- | --- | --- |
| `words` | `{ on?: string; off?: string; zero?: string }` | Words for true, false or 0 |
| `unit` | `WidgetExpr` | Drawn after the number |
| `digits` | `WidgetExpr` | How many decimals |
| `level` | `WidgetTextLevel` | How strong its colour is |
| `style` | `'minutes' \| 'words' \| 'largest'` | With `duration`: 2 hrs 21 mins, only the largest unit, or a number of minutes |
| `scale` | `'s' \| 'm' \| 'l'` | A size: 24, 32 or 40 |
| `typography` | `WidgetTypography` | Its type |
| `transition` | `WidgetTransition` | `none` changes the text without moving |
| `paint` | `string` | Its colour |
| `unitStyle` | `'compact'` | Draws the unit small |
| `unitTypography` | `WidgetTypography` | The unit's type |
| `fallback` | `string` | Shown when there is no value |
| `fallbackDigits` | `WidgetExpr` | How many decimals when `digits` is -1 |
| `magnitude` | `boolean` | Leaves out the minus sign |
| `format` | `'number' \| 'weekday' \| 'day' \| 'hour' \| 'duration' \| 'time' \| 'relativeDay' \| 'relativeTime' \| 'hourOfDay'` | How to read the value. [Values](../widgets/text-and-icons.md#values) lists them |
| `allDay` | `WidgetExpr` | With `relativeTime`: true shows "All day" for the time |
| `direction` | `'until' \| 'since'` | With `duration`: counts down `until` an instant, or up `since` it. Without it the value is a number of seconds |
| `pad` | `2` | `2` lines up one-digit numbers with two-digit ones |

### joined

```ts
joined(separator: string, ...parts: WidgetExpr[])
```

Joins texts with a separator, leaving out the ones that are missing.

### marquee

```ts
marquee(node: WidgetNode)
```

Keeps a text on one line, and slides it while it is too long.

### level

```ts
level(node: WidgetNode, level: NonNullable<WidgetTextLevel>)
```

How strong a text or icon is: `primary`, `secondary` or `tertiary`.

### paint

```ts
paint(node: WidgetNode, name: 'accent' | 'accentSecondary' | (string & { }))
```

Paints a text, value or icon: `accent` is the key colour, `accentSecondary` a quieter one, and any other name is a colour from the widget's palette.

### snap

```ts
snap(node: WidgetNode)
```

Changes a value, icon or text at once, without motion, for something that changes every second.

### unredacted

```ts
unredacted(node: WidgetNode)
```

Keeps a node as it is in the loading skeleton, such as a logo.

## Icons and pictures

### icon

```ts
icon(name: IconName | WidgetRef | WidgetRef & { map: 'weather'; }, label?: string, size?: number, filled?: WidgetExpr)
```

A Material Symbol, or a reference to an `iconSetting`. `filled` can follow a reference. Give a `label` when the icon says something the text doesn't.

### weatherCondition

```ts
weatherCondition(condition: WidgetRef)
```

The icon for a forecast's `condition`: `icon(weatherCondition(weather.field('condition')))`.

### disc

```ts
disc(content: WidgetNode, lit?: WidgetExpr, ring?: WidgetRef)
```

A round chip behind its content. `lit` lights it. `ring` draws progress around it from 0 to 100, or a turning arc while the value is null.

### image

```ts
image(source: WidgetRef | string, fallback: WidgetNode, label?: string, aspect?: number | string)
```

A picture, what to show without one, a description, and a ratio such as `1` or `'16:9'`. `source` is a report's picture field, or one of the extension's own images: `image('<extension id>:<name>', fallback)`.

### strip

```ts
strip(index: WidgetExpr, options?)
```

A thin coloured bar beside an item, such as `strip(item.color)` for an event. `tinted: 'keep'` keeps the colour on tinted displays.

| Option | Type | |
| --- | --- | --- |
| `tinted` | `'keep'` | Keeps its colour on a Tinted tile |

## Lists

### fitList

```ts
fitList(source: WidgetRef, options)
```

Shows as many rows as fit, and "2 more" for the rest.

| Option | Type | |
| --- | --- | --- |
| `limit` * | `number` | The most to show |
| `row` * | `(item, row: Row) => WidgetNode` | Draws an item. `row.marked` is true for the row that `mark` found |
| `key` | `(item) => WidgetRef` | What tells rows apart, such as an id. A row with buttons needs it |
| `where` | `(item) => WidgetRef` | Only rows where this is true |
| `mark` | `(item) => WidgetPredicate[]` | Marks the first row that matches, and any at the same time: see [Now and next](../widgets/lists.md#now-and-next) |
| `pin` | `(item, row: Row) => WidgetPredicate[]` | Rows that match come first, such as favourites |
| `filter` | `(item, row: Row) => WidgetPredicate[]` | Only rows that match |
| `end` | `(item) => WidgetRef` | When a row ends, so one that is over drops out |
| `groupBy` | `(item) => WidgetRef` | Puts a `heading` over each run of rows with the same value |
| `sortBy` | `(item) => WidgetRef` | The field to sort by |
| `remainder` | `false \| ((rest: Rest) => WidgetNode)` | Draws the line for the rows that don't fit, in place of "2 more". `false` leaves it out |
| `overflow` | `'scroll' \| 'page'` | For rows that don't fit, in place of "2 more": `scroll` moves them past, and `page` adds arrows |
| `days` | `number \| WidgetRef` | Only rows in this many days, with today, by `sortBy` or else `groupBy`. 1 to 31, or a setting, where 0 keeps all |
| `leading` | `(today) => WidgetNode` | Drawn before the rows, with today's date |
| `emptyDay` | `WidgetNode` | Drawn for today when it has no rows |
| `heading` | `(key) => WidgetNode` | Draws the heading of a group |
| `empty` | `WidgetNode` | Drawn when there are none |
| `linger` | `number` | Keeps a row that stops matching `filter` this many seconds before it leaves. Needs `key` |
| `flow` | `'wrap'` | Rows one after the other, on to a new line when they don't fit, `gap` apart |
| `gap` | `number` | The space between items |

### repeatList

```ts
repeatList(source: WidgetRef, options)
```

The first `limit` items of a list, down a column or across a row. `item` draws one, and also gets the lowest and highest of `scale`, the `count` that match, and the `total` and `mean` of `sum`.

| Option | Type | |
| --- | --- | --- |
| `limit` * | `number` | The most to show |
| `item` * | `(item, list: { low: WidgetRef; high: WidgetRef; today: WidgetRef } & ListSummary) => WidgetNode` | Draws an item |
| `axis` | `'vertical' \| 'horizontal'` | Down or across |
| `gap` | `number` | The space between items |
| `justify` | `'start' \| 'end' \| 'between'` | Where the items sit along it |
| `fill` | `boolean` | Shares the room equally |
| `fit` | `boolean` | Shows as many whole items as fit |
| `separator` | `WidgetNode` | Drawn between items |
| `ahead` | `boolean` | Leaves out today and earlier days |
| `scale` | `{ low: string; high: string }` | Two fields. `list.low` and `list.high` are their lowest and highest, for a `span` |
| `empty` | `WidgetNode` | Drawn when there are none |
| `sort` | `{ by: string; order: 'ascending' \| 'descending' \| WidgetRef }` | Sorts by a number, before `limit` |
| `distinct` | `string` | A field. Only the first item for each of its values is shown |
| `filter` | `(item) => WidgetPredicate[]` | Only items that match |
| `remainder` | `(rest: Rest) => WidgetNode` | Drawn after the items when there are more than `limit`. It gets the same as `fitList`’s |
| `count` | `(item) => WidgetPredicate[]` | Conditions. `list.count` is how many items meet them |
| `sum` | `string` | A number field. `list.total` and `list.mean` are about it |
| `columns` | `number` | Lays a list out in this many columns |
| `leading` | `WidgetNode \| ((list: ListSummary) => WidgetNode)` | Drawn before the first, when there are any |

### columns

```ts
columns(source: WidgetRef, options)
```

Items side by side in equal columns, as many as fit at `minWidth`. The rest are left off.

| Option | Type | |
| --- | --- | --- |
| `limit` * | `number` | The most to show |
| `minWidth` * | `number` | The narrowest a column gets |
| `item` * | `(item) => WidgetNode` | Draws an item |
| `gap` | `number` | The space between items |
| `ahead` | `boolean` | Leaves out today and earlier days |

### pager

```ts
pager(options?)
```

Where a paged list draws its arrows, such as in a header. Takes no room while every row fits.

| Option | Type | |
| --- | --- | --- |
| `count` | `false` | Leaves out "1–4 of 6" |

## Bars

### progress

```ts
progress(value: WidgetRef, total: WidgetRef, options?)
```

How far along a track is. `at` is when `value` was read and `running` when it moves, so the bar keeps going between reports. `times` shows the time played and left, and `seek` lets a finger move it.

| Option | Type | |
| --- | --- | --- |
| `seek` | `{ action: WidgetAction; arg: string; when?: WidgetPredicate[] }` | Lets a finger move it, and sends the position as `arg` |
| `at` | `WidgetRef` | When `value` was read, so the bar keeps moving |
| `running` | `{ field: WidgetRef } & { equals: WidgetScalar; not?: boolean }` | Moves only while this holds |
| `times` | `boolean` | Shows the time played and the time left |

### span

```ts
span(from: WidgetRef, to: WidgetRef, min: WidgetRef, max: WidgetRef)
```

A bar from one value to another on a track, such as a day's low to its high.

### gauge

```ts
gauge(value: WidgetSceneNumber, options)
```

One number against a range, as a ring, an arc or a row of ticks.

| Option | Type | |
| --- | --- | --- |
| `in` * | `[WidgetSceneNumber, WidgetSceneNumber]` | The lowest and highest value |
| `style` | `'ring' \| 'arc' \| 'half' \| 'ticks'` | Its shape: `ring` unless you say |
| `paint` | `string` | The value's paint: `accent` unless you say |
| `track` | `string` | The track's paint |
| `thickness` | `number` | How thick it is, or how wide a tick is |
| `count` | `number` | How many ticks: 24 unless you say, at most 96 |
| `center` | `{ digits?: number }` | Shows the number in the middle, with this many decimals |
| `labels` | `[string \| WidgetSceneNumber, string \| WidgetSceneNumber]` | What to write under its two ends |
| `equivalent` | `string \| WidgetSceneNumber` | What it says in words. The value unless you say |
| `unit` | `string` | Spoken after the value |
| `fallback` | `string` | Spoken when there is no value |

## Calendars

### monthGrid

```ts
monthGrid(events: WidgetRef, options?)
```

A month. Haku draws the dates, and `chip` draws an event. `month` counts from this one. `rows: 'six'` keeps every month the same height.

| Option | Type | |
| --- | --- | --- |
| `month` | `number \| WidgetRef` | 0 for this month, 1 for the next |
| `slots` | `number` | The most events in a day |
| `rows` | `'fit' \| 'six'` | `six` keeps the same height every month |
| `header` | `boolean` | Shows the names of the days |
| `outside` | `'muted' \| 'hidden'` | The days of other months |
| `marks` | `'none' \| 'underline'` | Marks days that have events |
| `chip` | `(item) => WidgetNode` | Draws an event |

### minical

```ts
minical(events: WidgetRef, options?)
```

A small month: only dates, with a mark under days that have events.

| Option | Type | |
| --- | --- | --- |
| `month` | `number \| WidgetRef` | 0 for this month, 1 for the next |
| `header` | `boolean` | Shows the names of the days |

### dayColumns

```ts
dayColumns(events: WidgetRef, days: 3 | 7, options)
```

Three days or a week in columns. `item` draws a timed event and `chip` one that takes the whole day.

| Option | Type | |
| --- | --- | --- |
| `item` | `(item) => WidgetNode` | Draws an event with a time |
| `chip` | `(item) => WidgetNode` | Draws an all-day event |
| `empty` | `WidgetNode` | Drawn on a day without events |
| `slots` | `number` | The most events in a day |
| `header` | `boolean` | Shows the names of the days |

### weekColumns

```ts
weekColumns(events: WidgetRef, options)
```

This week in columns, from the household's first weekday.

| Option | Type | |
| --- | --- | --- |
| `item` | `(item) => WidgetNode` | Draws an event with a time |
| `chip` | `(item) => WidgetNode` | Draws an all-day event |
| `empty` | `WidgetNode` | Drawn on a day without events |
| `slots` | `number` | The most events in a day |
| `header` | `boolean` | Shows the names of the days |

### timeline

```ts
timeline(source: WidgetRef, options)
```

Any list whose items have a start and an end, against the hours. Haku places each item by its time and length, side by side where they overlap, and draws a line at every mark and at now. The widget draws the items and the labels.

| Option | Type | |
| --- | --- | --- |
| `start` * | `(item) => WidgetRef` | When an item starts |
| `end` * | `(item) => WidgetRef` | When it ends |
| `item` * | `(item) => WidgetNode` | Draws an item |
| `filter` | `(item) => WidgetPredicate[]` | Only items that match |
| `brief` | `(item) => WidgetNode` | Draws an item whose block is lower than `tall` |
| `mark` | `(time: WidgetRef) => WidgetNode` | Draws the label of a mark, from its time |
| `now` | `WidgetNode` | The label beside the line for now |
| `hours` | `[number, number]` | Today, with the first and last hour it always covers. `[8, 21]` if left out |
| `tall` | `number` | The height that `item` needs. 44 if left out |
| `least` | `number` | The lowest a block gets. 18 if left out |
| `around` | `{ before: number; after: number }` | In place of `hours`: so many minutes before and after now |
| `every` | `number` | The minutes between marks. 60 if left out |

## Controls

### button

```ts
button(value: WidgetRef, action: WidgetAction, options)
```

Sends an action. With a `shape` it is one of Haku's buttons, with an `icon` and a label. Without one, draw it with `style`.

| Option | Type | |
| --- | --- | --- |
| `label` * | `string` | Its name, drawn when it has a `shape` |
| `arg` | `string` | With `sendValue`: the argument to send |
| `policy` | `WidgetPolicy` | When to send, and whether to show the new value at once or wait for the device |
| `size` | `'small'` | For rows of a list |
| `shape` | `'pill' \| 'wide' \| 'round'` | `round` is a circle, `pill` fits its label, `wide` shares the row |
| `args` | `Record<string, WidgetRef \| WidgetScalar>` | The action's arguments |
| `sendValue` | `boolean` | The value to send as `arg` |
| `plain` | `boolean` | Leaves out Haku's own look |
| `emphasis` | `'accent' \| 'muted' \| 'subdued'` | The colour of a plain one |
| `look` | `'regular' \| 'accent' \| 'quiet' \| 'danger'` | `accent` in the key colour, `regular` grey, `quiet` without a background, `danger` red |
| `color` | `string` | An `accent` button's colour |
| `confirm` | `string \| true` | Needs a second tap within 4 seconds. A string says what it asks |
| `busy` | `WidgetPredicate[]` | Shows it is working, and takes no taps, while these hold |
| `disabled` | `WidgetPredicate[]` | Dimmed, and takes no taps, while these hold |
| `outset` | `boolean` | A small glyph that is still easy to tap |
| `style` | `(state) => WidgetNode` | Draws it your way. `state` has the value and whether it is busy |
| `icon` | `IconName \| WidgetRef \| WidgetRef & { map: 'weather'; }` | Its icon, or an icon setting |
| `filled` | `boolean` | Fills the icon |
| `show` | `'icon' \| 'label' \| 'both'` | Its icon, its label or both. A round one shows its icon, the others both |

### toggle

```ts
toggle(value: WidgetRef, action: WidgetAction, options)
```

Switches something on and off. It sends the opposite of `value` as `arg`. `plain` leaves out Haku's own look.

| Option | Type | |
| --- | --- | --- |
| `arg` * | `string` | The argument of the action that takes the new value |
| `label` * | `string` | Its name, for a screen reader |
| `policy` | `WidgetPolicy` | When to send, and whether to show the new value at once or wait for the device |
| `args` | `Record<string, WidgetRef \| WidgetScalar>` | Other arguments, such as the row it is on |
| `plain` | `boolean` | Leaves out Haku's own look |
| `emphasis` | `'accent' \| 'muted' \| 'subdued'` | The colour of a plain one |
| `outset` | `boolean` | A small glyph that is still easy to tap |
| `style` | `(state) => WidgetNode` | Draws it your way. `state` has the value and whether it is busy |

### range

```ts
range(value: WidgetRef, action: WidgetAction, options)
```

A slider. `style` draws it your way, `limits` narrows it to what the device reports, and `tap` sends another action when it is tapped.

| Option | Type | |
| --- | --- | --- |
| `max` * | `number` | The highest value |
| `min` * | `number` | The lowest value |
| `step` * | `number` | The size of a step |
| `arg` * | `string` | The argument of the action that takes the new value |
| `label` * | `string` | Its name, for a screen reader |
| `style` | `(state) => WidgetNode` | Draws it your way. `state` has the value and whether it is busy |
| `policy` | `WidgetPolicy` | When to send, and whether to show the new value at once or wait for the device |
| `gradient` | `'warmth'` | Paints the tile from warm to cool, for kelvin |
| `travel` | `WidgetPredicate[]` | The device is still moving while these hold |
| `axis` | `'horizontal' \| 'vertical'` | Across or up |
| `track` | `'none' \| 'bar' \| 'groove'` | Fills the tile (`none`), or draws a `bar` or a thicker `groove` |
| `ends` | `{ low: IconName; high: IconName }` | Icons at the ends of a `groove` |
| `meter` | `WidgetExpr` | False hides the level |
| `limits` | `{ min?: WidgetRef; max?: WidgetRef; step?: WidgetRef }` | The device's own limits, inside `min` and `max` |
| `drag` | `'absolute' \| 'relative'` | `absolute` goes to the finger, `relative` moves with it |
| `tap` | `{ action: WidgetAction; arg: string; value: WidgetRef }` | Sends this action on a tap |
| `tapStyle` | `(state) => WidgetNode` | Draws it when only the tap works |
| `chip` | `WidgetNode` | A button in the top corner |

### stepper

```ts
stepper(value: WidgetRef, action: WidgetAction, options)
```

− and + around a value.

| Option | Type | |
| --- | --- | --- |
| `arg` * | `string` | The argument of the action that takes the new value |
| `label` * | `string` | Its name, for a screen reader |
| `domain` * | `{ min: number \| WidgetRef; max: number \| WidgetRef; step: number \| WidgetRef } \| { choices: WidgetRef }` | The limits and the step, or the choices |
| `policy` | `WidgetPolicy` | When to send, and whether to show the new value at once or wait for the device |
| `axis` | `'horizontal' \| 'vertical'` | Across or down |
| `plain` | `boolean` | Each half of the tile is a button |
| `controls` | `'leading' \| 'trailing'` | Puts both buttons on one side |
| `decrement` | `WidgetNode` | Draws the − button |
| `increment` | `WidgetNode` | Draws the + button |
| `style` | `(state) => WidgetNode` | Draws it your way. `state` has the value and whether it is busy |

### choice

```ts
choice(value: WidgetRef, action: WidgetAction, options)
```

One of a list of strings, as segments or, with `appearance: 'chips'`, round chips. Names and icons come from `reported` (the device's own), then `labels` and `icons`. `owner` reads a `listSetting` and an `optionIconsSetting`.

| Option | Type | |
| --- | --- | --- |
| `arg` * | `string` | The argument of the action that takes the new value |
| `label` * | `string` | Its name, for a screen reader |
| `options` * | `WidgetRef` | The device's list of options |
| `limit` * | `number` | The most options to show. The drawer has the rest |
| `icons` | `Record<string, IconName>` | An icon for each option |
| `labels` | `Record<string, string>` | A name for each option |
| `policy` | `WidgetPolicy` | When to send, and whether to show the new value at once or wait for the device |
| `reported` | `{ labels?: WidgetRef; icons?: WidgetRef }` | The device's own names and icons |
| `owner` | `{ order?: WidgetRef; icons?: WidgetRef }` | The order and icons the Owner chose, from `listSetting` and `optionIconsSetting` |
| `exclude` | `string[]` | Options to leave out |
| `arrangement` | `'row' \| 'stack' \| 'balanced'` | `stack` is one in each row, `balanced` makes two rows |
| `show` | `WidgetRef \| 'label' \| 'icon' \| 'both'` | Names, icons or both |
| `appearance` | `'chips' \| 'segments'` | `chips` draws round buttons |
| `selected` | `WidgetPredicate[]` | Lights the current option only while these hold |

### more

```ts
more(options?)
```

The More button, which opens the widget's drawer. Holding the tile opens it too.

| Option | Type | |
| --- | --- | --- |
| `outset` | `boolean` | A small glyph that is still easy to tap |

## Drawer

### drawer

```ts
drawer(sections: { label?: string; when?: WidgetPredicate[]; rows: WidgetDrawerRow[] }[], title?: WidgetExpr)
```

What the More button opens. The title is the device's name unless you give one.

### section

```ts
section(label: string, ...rows: WidgetDrawerRow[])
```

Rows of the drawer, with or without a heading.

### toggleRow

```ts
toggleRow(label: string, value: WidgetRef, action: WidgetAction, options)
```

A switch with an icon.

| Option | Type | |
| --- | --- | --- |
| `arg` * | `string` | The argument of the action that takes the new value |
| `policy` | `WidgetPolicy` | When to send, and whether to show the new value at once or wait for the device |
| `when` | `WidgetPredicate[]` | Shown only while these hold |
| `icon` | `IconName` | Its icon, unless it is a power switch |

### levelRow

```ts
levelRow(label: string, value: WidgetRef, action: WidgetAction, options)
```

A slider. `gradient: 'warmth'` paints it warm to cool, for a colour temperature in kelvin.

| Option | Type | |
| --- | --- | --- |
| `arg` * | `string` | The argument of the action that takes the new value |
| `min` * | `number` | The lowest value |
| `max` * | `number` | The highest value |
| `policy` | `WidgetPolicy` | When to send, and whether to show the new value at once or wait for the device |
| `when` | `WidgetPredicate[]` | Shown only while these hold |
| `step` | `number` | The size of a step |
| `limits` | `{ min?: WidgetRef; max?: WidgetRef; step?: WidgetRef }` | The device's own limits, inside `min` and `max` |
| `unit` | `string` | Drawn after the number |
| `gradient` | `'warmth'` | Paints it from warm to cool, for kelvin |

### stepperRow

```ts
stepperRow(label: string, value: WidgetRef, action: WidgetAction, options)
```

− and + around a value.

| Option | Type | |
| --- | --- | --- |
| `arg` * | `string` | The argument of the action that takes the new value |
| `domain` * | `{ min: number \| WidgetRef; max: number \| WidgetRef; step: number \| WidgetRef }` | The limits and the step, or the choices |
| `policy` | `WidgetPolicy` | When to send, and whether to show the new value at once or wait for the device |
| `when` | `WidgetPredicate[]` | Shown only while these hold |
| `unit` | `string` | Drawn after the number |

### choiceRow

```ts
choiceRow(label: string, value: WidgetRef, action: WidgetAction, options)
```

One of a list of strings. More than five open as a list.

| Option | Type | |
| --- | --- | --- |
| `arg` * | `string` | The argument of the action that takes the new value |
| `options` * | `WidgetRef` | The device's list of options |
| `policy` | `WidgetPolicy` | When to send, and whether to show the new value at once or wait for the device |
| `when` | `WidgetPredicate[]` | Shown only while these hold |
| `labels` | `Record<string, string>` | A name for each option |
| `icons` | `Record<string, IconName>` | An icon for each option |
| `reported` | `{ labels?: WidgetRef; icons?: WidgetRef }` | The device's own names and icons |
| `owner` | `{ order?: WidgetRef; icons?: WidgetRef }` | The order and icons the Owner chose, from `listSetting` and `optionIconsSetting` |
| `exclude` | `string[]` | Options to leave out |

### pairRow

```ts
pairRow(first: DrawerControl & WidgetChoiceOptions & { kind: 'choice' }, second: DrawerControl & WidgetChoiceOptions & { kind: 'choice' }, when?: WidgetPredicate[])
```

Two choices side by side.

### togglesRow

```ts
togglesRow(label: string, items: WidgetRef, action: WidgetAction, options)
```

A switch for each item of a list, such as the lamps in a group.

| Option | Type | |
| --- | --- | --- |
| `arg` * | `string` | The argument of the action that takes the new value |
| `itemLabel` * | `(item) => WidgetRef` | The name of an item |
| `value` * | `(item) => WidgetRef` | Whether an item is on |
| `policy` | `WidgetPolicy` | When to send, and whether to show the new value at once or wait for the device |
| `when` | `WidgetPredicate[]` | Shown only while these hold |
| `args` | `(item) => Record<string, WidgetRef \| WidgetScalar>` | Says which item to switch |

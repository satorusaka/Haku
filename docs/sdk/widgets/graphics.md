# Graphics authoring · SDK

This is the first working scene slice in the SDK contract. It builds JSON at authoring time; marks contain no callbacks at runtime. The trusted renderer owns geometry evaluation, sizing, clipping and updates. See Linear [15 · Graphics, shared geometry and time](https://linear.app/haku-displays/document/15-graphics-shared-geometry-and-time-hak-174-8ffee1c56ced) and [22 · Milestone 2 implementation plan](https://linear.app/haku-displays/document/22-milestone-2-graphics-foundations-implementation-plan-7666d7451ff8).

## Watch authoring

```ts
import { clock, hand, line, mul, repeat, rotate, scene, stack, text, widget } from 'haku-sdk/widgets'

const face = scene([100,100], [
  repeat(60, i => rotate(mul(i,6),50,50,line(50,5,50,9,1,'accent'))),
  hand(clock.hourAngle,28,5,'primary',{sweep:'hour'}),
  hand(clock.minuteAngle,14,2,'primary',{sweep:'minute'}),
], {equivalent:clock.shortTime,cadence:'minute'})

export default widget('demo.watch','1.0.0','Watch',[],{'4x4':{
  root:stack({axis:'vertical',align:'center',justify:'between',fill:true},
    face,text(clock.shortTime,'label',{family:'mono',size:14,weight:'medium'})),
}})
```

`scene(size, marks, options)` emits one leaf. `repeat` requires a literal count and gives its callback the scoped `$index` reference. `rotate(angle,cx,cy,...marks)` emits a group whose children rotate around the supplied pivot. `hand(angle,endpointY,stroke,paint)` emits a line from the 50,50 center to 50,endpointY. Time angles use clockwise degrees from +X; the hand starts pointing up, so 10:09 resolves to 304.5° and 54°.

A fixed-size scene scales to fit its box, centred. `align: 'start'` or `'end'` puts it at the start or end of whichever axis has room left over (top or bottom, left or right), such as the Year page's week bars kept at the foot of the page.

The equivalent and visible caption both use host-localized `$clock.shortTime`, while hour and minute angles use the same host civil-time snapshot. Text outside the scene can read every clock field except the hand angles (see [Clock fields](#clock-fields)). Minute cadence asks the host scheduler for updates at minute boundaries; callbacks are not used to advance time. `fallback` supplies a readable equivalent when the host value is unavailable.

### Sweeping hands

A group with `sweep: 'hour' | 'minute' | 'second'` turns continuously instead of stepping. Its `rotate` angle must be the matching clock angle directly (`$clock.hourAngle`, `$clock.minuteAngle` or `$clock.secondAngle`), and it can't use a `transforms` list. Pass `{sweep}` to `hand`, or set it on `group`.

* On a live host clock, the host draws the group unrotated inside one linear CSS rotation per period (12 h, 60 min, 60 s), phased by a negative `animation-delay` from the exact host time. It runs on the compositor, with no re-render or timer per second. Every render that moves its phase (each minute, a wake, a time zone change) restarts the rotation from the new phase, because a running CSS animation keeps its first start time and a new delay alone would add the time since the first render to the hand (HAK-256).
* Under low power or reduced motion, hands don't sweep: they step with the minute clock, and second hands aren't drawn.
* Pinned previews, such as Studio fixtures and visual baselines, draw every hand statically at the pinned time, the second hand included.
* `$clock.secondAngle` is valid only as the angle of a `sweep: 'second'` group, because anything else would need a render every second. The second hand is opt-in for each widget.

## Scene size

`scene([width, height], ...)` draws in logical coordinates that the host scales to fit, keeping the aspect ratio (contain). Use it for dials and faces with a fixed shape, such as the Watch.

`scene('fill', ...)` draws in the CSS pixels the scene receives, with no letterboxing, so one declaration reaches every edge at every footprint and zoom. The host measures the layout box (ignoring CSS transforms, so Studio's canvas scale does not change it), rounds it to hundredths and draws nothing until it is known.

Either way, `sceneSize.width` and `sceneSize.height` (`$scene.width`, `$scene.height` on the wire) read the scene's resolved coordinate size: the logical size of a fixed scene, or the measured pixels of a fill scene. Place marks against them, for example a lit edge at `sub(sceneSize.height, 1.3)` across `sceneSize.width`. Validation cannot know a fill scene's size, so expressions that read it are checked for type and bounded work, and the renderer suppresses geometry that resolves outside the coordinate domain.

### Repeats that follow the size

`repeat(count, body)` takes a literal count. `repeat({ count, max }, body)` takes an expression count, floored and clamped to 0…max, where `max` is a literal that validation charges against the cost budget before anything expands. A fill scene draws in layout units: `sceneSize` is its box in CSS pixels over the page zoom, and the host scales the drawing by the zoom, so marks, text and pitches keep their size relative to the rest of the tile at every zoom. The Blind's slats keep v2's 8-unit pitch this way:

```ts
const pitch = 8
repeat({ count: add(div(sceneSize.height, pitch), 1), max: 120 },
  i => rect(0, mul(i, pitch), sceneSize.width, 6, 'levelStrong'))
```

### Dashes

Lines, arcs and stroked paths accept `dash`: up to eight alternating drawn and gap lengths, each a scene number, so `[4, 4]` in a fill scene scales with the zoom like everything else in it. A missing or negative length draws the stroke solid.

### Part of a stroke

`trim: [from, to]` on a line, an arc or a stroked path draws the part between two fractions of its length (HAK-735). Each is a scene number, clamped to 0…1; when nothing is left between them, no cap shows. It can't be combined with `dash` (`INVALID_PAINT`). With `pen(mark)` the stroke [draws itself](motion.md#scene-glides-hak-253) when the trim changes.

### Accent and level paints

Inside a `tone(…)` modifier the `accent` paint of scenes and charts is the tone's colour (HAK-490), as it is for accent text, so part of a widget can take an entry's colour (`tone(item['entry.color'])`). The Owner's colour for the whole widget is its colour setting (`colorSetting`, [charts](charts.md#owner-settings)), which paints the widget's accent. System paints include `level`, `levelStrong` and `levelFaint`: the lit edge and the strong and faint tints of a filled amount, matching v2 level controls in dark, light and tinted modes. Use them for drawn controls instead of `accent` with opacity.

## Serialized shape

The CLI lowers the example to ordinary versioned JSON. Its scene portion is equivalent to:

```json
{
  "type":"scene",
  "size":[100,100],
  "equivalent":{"ref":"$clock.shortTime"},
  "marks":[
    {"type":"repeat","count":60,"body":{"type":"group","rotate":[{"op":"mul","args":[{"ref":"$index"},6]},50,50],"children":[{"type":"line","from":[50,5],"to":[50,9],"stroke":1,"paint":"accent"}]}},
    {"type":"group","rotate":[{"ref":"$clock.hourAngle"},50,50],"children":[{"type":"line","from":[50,50],"to":[50,28],"stroke":5,"paint":"primary"}]},
    {"type":"group","rotate":[{"ref":"$clock.minuteAngle"},50,50],"children":[{"type":"line","from":[50,50],"to":[50,14],"stroke":2,"paint":"primary"}]}
  ],
  "cadence":"minute"
}
```

## Blind control style

The [Blind example](../../../examples/widgets/blind.ts) makes a vertical absolute range the whole tile. `track: 'none'` leaves the range's appearance to its style: a fill scene with the title overlaid top-leading and the readout bottom-leading, so the drawing covers every pixel of the tile as in v2. The host owns tapping, dragging, release delivery, keyboard, accessibility and action authorization.

- `mapClamp(control.actual, 0, 100, height, 0)` sets the height of the clip over the slats, which hang from the tile top at v2's 8-unit pitch. The scene equivalent and visible readout use the same authoritative report. A fully open blind has an empty clip. A missing report leaves the slats hidden and shows the position fallback.
- `control.target` places a dashed, dimmer line where the blind is headed after release; `control.draft` places a solid line under the finger. With 30% actual and 80% draft, the clip covers 70% of the drawing and the solid line is 20% of the way down. Each line is omitted when its value is missing.
- Stop is the range's `chip`: a button the host places top-trailing over the control, outside the drag surface, shown when the report advertises Stop support and says Opening or Closing. It has its own authorization, command and 44-unit target, and layout inspection treats it as sitting above its own range rather than overlapping another control.

## Corner chips

`range(value, action, { chip })` takes one `button` (it may carry `when` conditions and modifiers). The chip is validated as an ordinary top-level button, so a control inside its style is still nested and rejected. Use it for a secondary action that belongs to a full-tile control, such as Stop on a moving cover.

`travel` takes the same conditions as `when`. While they all hold, the device is travelling; when they stop holding (after Stop, at the wall switch or on arrival short of the target), the range drops the target it sent, so the Blind's dashed line goes as in v2.

The matched-pitch review renders both footprints at 75% and 100% next to v2. See the [example verification guide](../../../examples/widgets/README.md#verify-the-examples) for the comparison boards.

## Scene text

`sceneText(at, text, size, paint, options)` draws text inside a scene. Use it for numerals on a face or a reading at the centre of a gauge.

```ts
// Twelve numerals on a 36-unit radius; $index runs 0–11.
const at = i => [add(50, mul(36, sinDeg(mul(add(i, 1), 30)))), sub(50, mul(36, cosDeg(mul(add(i, 1), 30))))]
repeat(12, i => sceneText(at(i), add(i, 1), 9, 'primary', { weight: 'medium' }))
```

* The `text` argument can be a literal of up to 32 characters, a bound string or number field such as `clock.shortTime`, or a number expression. Numbers are formatted in the display's locale with `digits` decimals (default 0). `digits` may also be a bound integer, such as a list entry's own `digits` (0 while it is unknown), and `suffix` (up to 8 characters) follows the number, such as a degree sign (HAK-490); both are rejected on literal text. `grouping: false` drops the thousands separator, for a year (2026, not 2,026).
* `size` is in scene units, so text scales with the scene. The host sets optical size from the drawn pixel size, so a numeral drawn large gets the display cut.
* `family`, `weight`, `width` and `numerals` work as they do on text nodes (see [Type](README.md#type)). The default family is the tile's.
* Bound and computed text uses tabular figures, so a changing number does not shift; literal text uses proportional ones. Text is centred vertically on `at`, and `anchor` (start, middle or end) sets the horizontal edge.
* Each text run costs eight segments, so the repeat limit of 400 runs fits within the 6400-segment budget. The stress proof draws 400 numerals in about 6 ms in the lab.
* For large numerals on a face or gauge, use a heavy weight and a wide width, for example `{ weight: 'heavy', width: 151 }`. `case: 'upper'` upper-cases the text in the display's locale. `maxWidth` (scene units, a number or expression) sets the widest the text may be drawn: a longer text, such as a big reading over a narrow bar, is set smaller to fit and never larger than `size`. It fits the text's own width, and an italic letter can draw a little past that, so leave some room in the scene beside italic text.
* The clock also binds `clock.weekday`, a short weekday name such as Tue in the display's locale, and `clock.day`, the day of the month. Both use the display's time zone, so a face shows the local date.
* Bound strings are cut to 32 characters when drawn. Text glides with `glide()` like any other mark, so a number expression counts towards its new value.

## Clock fields

`clock` (`$clock.*` on the wire) gives the host's civil time in the household's time zone, locale, hour cycle and first
weekday. Widgets never read the device clock. Hand angles only work inside scenes; every other field also binds in text,
values and `when` conditions, so a clock or date can be ordinary text. A typo is `FIELD_MISSING` at build.

A widget that shows digital time can let the Owner pick its clock, as v2's Clock did (ADR-040, HAK-354): declare one
`hourCycle` setting (SDK `hourCycle: hourCycleSetting('Clock')`). Its values are `auto` (the household's Time format,
the default), `h23` and `h12`; Studio shows them as Household, 24-hour and 12-hour. The host applies it to the whole
widget: `$clock` (`shortTime`, `hours`, `h12`), `$sun` times and `value` formats `time` and `hourOfDay` all follow it,
so the face needs no other change. A second `hourCycle` setting fails with `HOUR_CYCLE_SETTING`.

| Field | Type | Example (Tue 15 Dec 2026, 15:42, en-GB) | Changes |
| --- | --- | --- | --- |
| `now` | instant | `2026-12-15T15:42:00.000Z`, for `after` and `before` conditions | minute |
| `hourAngle`, `minuteAngle`, `secondAngle` | number, scenes only | 30·(h mod 12 + m/60), 6·m | minute |
| `shortTime` | string | `15:42` (`3:42 pm` on a 12-hour household) | minute |
| `hours` | string | `15`; two digits on a 24-hour clock (`09`), none on a 12-hour clock (`3`) | minute |
| `minutes` | string | `42`, always two digits | minute |
| `minute` | integer 0–59 | `42` | minute |
| `minuteOfDay` | integer 0–1439 | `942`: minutes since midnight, for countdowns and placing now on a 24-hour dial | minute |
| `words` | string | `Just after twenty to four`, to the nearest five minutes (English households; others get `shortTime`) | minute |
| `wordsSentence` | string | `It’s just after twenty to four` | minute |
| `hour` | integer 0–23 | `15`, whatever the hour cycle | minute |
| `pm` | boolean | true from 12:00 to 23:59 | minute |
| `dayPeriod` | string | `pm` (`PM` in en-US, `午後` in ja-JP); show it `when` `h12` is true | minute |
| `h12` | boolean | true on a 12-hour household | midnight |
| `weekday`, `weekdayLong` | string | `Tue`, `Tuesday` | midnight |
| `weekdayIndex` | integer 0–6 | `1`: days since the household's first weekday (Monday here) | midnight |
| `day` | integer 1–31 | `15` | midnight |
| `dayPadded` | string | `05`: two digits, rolls like `minutes` | midnight |
| `daysInMonth` | integer 28–31 | `31` | midnight |
| `dateWords` | string | `Tuesday, the fifteenth of December` (English); `12月15日火曜日` in ja-JP | midnight |
| `dateWordsDay` | string | `Tuesday, the fifteenth`: the first line of `dateWords` (other locales: the whole date) | midnight |
| `dateWordsMonth` | string | `of December`: the rest (empty in other locales) | midnight |
| `week` | list of 7 days | this week in the household's week order; see [The week](#the-week) | midnight |
| `month`, `monthShort`, `monthLong` | integer 1–12, string | `12`, `Dec`, `December` | midnight |
| `year` | integer | `2026` | midnight |
| `weekNumber`, `weeksInYear` | integer | ISO 8601: `51`, `53` | midnight |
| `dayOfYear`, `daysInYear` | integer | `349`, `365` | midnight |

* Text can show a string field or an integer as plain digits. Use a value to format a number in the display's locale.
* A value bound to `hours` or `minutes` rolls its changed digits like a number, always upward, so 59 → 00 rolls on.
* The host schedules re-renders by what a layout reads: any `minute` field (or a scene with `cadence: 'minute'`) re-renders
  on each minute boundary; a layout that reads only `midnight` fields re-renders once a day, at local midnight.
* Sunrise and sunset come from the Milestone 6 `$sun` scope, not from the clock.
* `words`, `wordsSentence` and `dateWords` come from a host phrase table, never from author strings. Only English has one
  today. Give phrases room with `typography: { lines: 3 }` (text wraps to at most four lines).

### Sun fields

`sun` (`$sun.*` on the wire) is sunrise and sunset from the household location, with no grant. The host sends today's and
the next sunrise and sunset; the renderer derives the rest from them and the clock, so daylight and the countdown stay
live. Every field is absent on a day the sun doesn't rise or set, so give text a fallback. Complications read only
`nextRising` and `nextSetting`.

| Field | Type | Example (Singapore, 15 Dec, 15:42) | Changes |
| --- | --- | --- | --- |
| `nextRising`, `nextSetting` | instant | tomorrow's 06:58, today's 19:05; format with `value(…, { format: 'time' })` | minute |
| `rising`, `setting` | instant | today's 06:58 and 19:05, kept after they pass | midnight |
| `riseHour`, `setHour` | number 0–24 | `6.967`, `19.083`: local hours, to place them on a dial or curve | midnight |
| `riseTime`, `setTime` | string | `06:58`, `19:05`: today's times as the household shows them, for scene labels | midnight |
| `daylight` | boolean | true between today's sunrise and sunset | minute |
| `minutesToNext` | integer | `203`, to whichever of the next sunrise or sunset comes first, rounded down | minute |
| `untilNext` | string | `3h 23m` in the display's language | minute |

A 24-hour dial with noon at the top turns hour `h` to `(h − 12) × 15` degrees: rotate the sun marker by
`mul(sub(div(clock.minuteOfDay, 60), 12), 15)` and draw the daylight arc from `riseHour` to `setHour` (arcs start at
3 o'clock, so subtract 90 from the start). Dim the marker at night with `select(sun.daylight, 1, 0.45)`.

The host sends `$sun` again after local midnight so today's fields move to the new day. In the dev lab they are fixed at
the fixture clock.

### The week

`clock.week` is this week's seven days, starting on the household's first weekday (Monday or Sunday, or Saturday where
the household picks it). Each day has:

| Field | Type | Example (Tuesday 15 December) |
| --- | --- | --- |
| `weekday`, `weekdayLong` | string | `Tue`, `Tuesday` |
| `weekdayMin` | string | `Tu`: the first two letters of the short name (`火` in ja-JP), for narrow week columns |
| `narrow` | string | `T`; several days can share one |
| `day`, `month` | integer | `15`, `12`; the week can cross into the next or previous month or year |
| `today`, `past` | boolean | today, and the days of this week before it |
| `weekend` | boolean | the locale's weekend (Saturday and Sunday in most regions, Friday and Saturday in Israel) |

Read the days by position with `clockWeekDay(i)` (`$clock.week.<0–6>.<field>` on the wire), for a strip of seven
columns or a week column that spreads over a fixed height:

```ts
stack({ axis: 'horizontal', justify: 'between' }, ...([0, 1, 2, 3, 4, 5, 6] as const).map(i => {
  const day = clockWeekDay(i)
  return stack({ axis: 'vertical', align: 'center' }, caption(day.narrow),
    when(text(day.day), { field: day.today, equals: false }),
    when({ ...text(day.day), accent: true }, { field: day.today, equals: true }))
}))
```

Or lay the week out as a list with `fitList(clock.week, { limit: 7, row: day => ... })`; a day's integers go in a `value`. A list drops the days that don't
fit behind an honest "N more", so prefer positions where all seven must show.

### Day and night

`clock.hour` and `clock.pm` are on a 24-hour clock whatever the display's 12- or 24-hour setting. Use them with
`select()` to light a mark by day or night, for example `select(clock.pm, 1, 0)` for a PM lamp, or
`select(compare('gte', clock.hour, 19), 1, 0)` for a mark that lights after 7 pm.

## Theme

`environment('dark')` (`$env.dark` on the wire) is true while the display shows its dark theme. It works in a `when` condition, to choose a layout per theme, and in a scene `select()`, so a mark can change strength between themes: `group(glow, { opacity: select(environment('dark'), 0.7, 0.9) })`.

Palette colours already carry a light and a dark value. A gradient stop's opacity can do the same: write `{ light, dark }` in place of the literal, each 0–1.

```ts
// A recess bevel that shades deeper and catches less light on a dark tile.
bevel: { type: 'linear', from: [22, 16], to: [78, 84], stops: [
  [0, 'shade', { light: 0.3, dark: 0.55 }], [0.5, 'shade', 0], [1, 'shine', { light: 0.5, dark: 0.2 }],
] }
```

The pair is a literal. Chart gradients, such as `verticalFade(paint, top, bottom)`, take the same pair.

## Gradients

A gradient is `linear`, `radial` or, since HAK-676, `angular`: `{ type: 'angular', center, start?, sweep?, stops }`. Its stops run around the centre, clockwise in degrees from three o'clock as an arc does, over `sweep` (default 360, negative for the other way). A shorter sweep holds its last colour for the first half of the rest of the turn and its first colour for the second half, so a round line cap past either end keeps its colour.

In a scene the geometry (points, radius, start, sweep) takes scene numbers, so a gradient can follow `sceneSize`, a value or the clock. `$index` and `$clock.secondAngle` are not available there: a definition is drawn once per scene, and seconds are never re-rendered. A gradient whose number is missing isn't defined, and marks that use it draw nothing. Stops stay literal. A chart's gradients keep literal geometry in plot fractions.

SVG has no angular gradient, so the renderer draws one as a pattern of 240 flat slices, about one for each step of an 8-bit colour, and a few wide ones where the colour doesn't change. The slices are not antialiased, so every pixel belongs to one slice and no seam shows, also where they are see-through. CSS `conic-gradient` in a pattern draws nothing in Chromium or WebKit. Each angular gradient is charged 240 segments. To turn one with a hand, put the mark it paints in the hand's rotated group: the slices then stay as they are.

## Soft shadow

`group(children, { shadow: 'soft' })` casts the host's soft shadow under the group. The host sets the offset, blur and colour, and scales them with the scene. The shadow always falls down the screen, even when the group rotates or sweeps, so a turning hand casts it onto the hands beneath it. Each shadowed group costs one clip use.

A shadowed hand that sweeps redraws its shadow every frame, which costs more than a plain sweep. Use it on one hand per face. Kiosk frame cost is measured in HAK-256.

## Blur

`group(children, { blur })` blurs the group's content by a standard deviation in scene units. It is a literal greater than 0 and at most 12, so the host makes one filter for each distinct value. Use it for glows and blooms: draw the lit marks again, wider and in a glow colour, inside one blurred group under the sharp ones. One blurred group can hold many marks, and children keep their own opacity, so a repeat of 60 ticks that light one by one needs a single filter.

A blur is drawn again whenever something over it moves, and its cost grows with the area the group covers. Under a sweeping second hand, keep blurred groups small, and don't sweep a blurred hand: let it `glide` each minute. The [Dress clock](../../../examples/widgets/dress-clock.ts) took 36% of a core with one dial-wide blur and 9% without it (software drawing, 4×4 at 150%).

The filter wraps the group outside its own transform, so a turned group stays inside its region. Each blurred group costs one clip use. Kiosk frame cost of large blurred layers is measured in HAK-256.

## Watch face example

`examples/widgets/watch-face.ts` builds a face at 4×4 and at the full 10 × 6 grid. Its settings are:

* **Style:** Sport, Classic or Minimal.
* **Colour:** Accent or Mono.
* **Numerals:** none, 12-3-6-9, or all.
* **Second hand:** off by default.

Each style and colour pair is its own scene, chosen with `when`. Numerals and the second hand use a group `opacity` from `select()` on a setting. The host skips a group at zero opacity entirely, so a hidden second hand costs nothing.

## Current slice and limits

The public builders currently cover line, arc, rectangle, circle, path, dots, text, transformed group, repeat and the Watch clock helpers, plus numeric expressions and local gradient/clip definitions. Static declarations lower to the same mark records. Repeat and expression work are bounded in the contract and validated by the host.

Image scene marks are outside this slice. The Watch's visible caption is still a normal UI text node outside the scene. Linear gradients and expanded invalid-scene diagnostics need further conformance coverage. D3 evaluation is private and no dependency choice is made. Production cost thresholds require calibrated kiosk measurements; see [Scene cost and kiosk measurement](scene-measurement.md) for what the lab records and the kiosk checklist.

## Dots

`dots` draws a pattern of rows on an even grid: maps, pixel art, heat maps. The pattern is text, so a report can hold one: up to 4,096 characters and 128 places each way, with a number repeating what follows it (`12.3a`). Each fill is one SVG path of zero-length strokes with round or square ends. A literal pattern is charged one segment per 8 dots, and one from data as a full grid. A pattern that can't be read fails validation when literal and draws nothing when it comes from data.

## Lit dial example

`examples/widgets/lit-dial.ts` is a handless clock at 2×2 and 4×4, after a lit-dial desk clock. The tile keeps Haku's own background and corners; the dial is sunk into it with a bevel whose translucent stops shade any background. There are no hands: the current hour's numeral lights, and the minute ticks light one by one from 12.

* Each tick is drawn unlit at 12 and turned into place. A lit copy on top has the opacity `select(compare('lte', mul(i, 6), clock.minuteAngle), 1, 0)`.
* A numeral lights while `clock.hourAngle` is inside its 30° sector, with 12 owning 0°–30°.
* The glow is one blurred group holding wider copies of the lit ticks and numerals, under the sharp ones.
* The bevel's stop opacities follow the theme: a deeper shade and a softer catch light on a dark tile.
* Settings: **Finish** (Match theme, Silver, Graphite) and **Date**, on by default, in the centre of the dial.

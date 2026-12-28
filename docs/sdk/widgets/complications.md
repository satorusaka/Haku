# Package kinds and complications

Every package says what it is with a required `kind`. There's no default, so nothing is guessed from a package's shape. The plan is in [29 · Milestone 6 plan](https://linear.app/haku-displays/document/29-milestone-6-full-page-complications-and-covers-implementation-plan-725a38d00f7d) (step 1, HAK-259).

| Kind | What it has | Built with |
| --- | --- | --- |
| `widget` | Inputs, settings and footprint layouts. A Full Page widget will be a widget with a `page` layout (step 2). Any Full Page widget can also be a cover by declaring `presents` (step 5). | `widget()` |
| `complication` | Inputs, settings and grants like a widget, but no layouts: one `shape` and its `content`. A Full Page face shows it in a slot. | `defineComplication()` |

A complication can't be placed on a page by itself. The lab server refuses to publish one with `NOT_A_WIDGET`.

## Declaring a complication

```ts
import { concat, defineComplication, fmt, sun } from 'haku-sdk/widgets'

export default defineComplication({
  key: 'demo.sunset', release: '1.0.0', title: 'Sunset', shape: 'inline',
  content: {
    icon: 'sunset',
    text: fmt.time(sun.nextSetting),          // "19:00", or "7:00 pm" for a 12-hour household
    label: 'Sunset',
    spoken: concat('Sunset at ', fmt.time(sun.nextSetting)),
    short: 'Sunset',                          // small slots, and days without a sunset
  },
})
```

The references are [Sunset](../../../examples/widgets/sunset.ts) (`inline`) and [Date](../../../examples/widgets/date.ts) (`text`, such as "Sat 12" with the label "Dec").

### Shapes

| Shape | Content | Text limit |
| --- | --- | --- |
| `inline` | A required icon and text. | 24 characters |
| `text` | Short text and an optional label. No icon. | 16 characters |
| `value` | Bars and rings. Reserved: validation refuses it until a later milestone. | |

The label is at most 24 characters, `short` at most 10 and `spoken` at most 120.

### Text

Each text form is a list of parts joined in order. Build it with `concat(...)`, or pass one part.

* A literal string.
* A binding: a string or whole-number field of the complication's own inputs, a setting, a `$clock` field (`shortTime`, `hour`, `weekday`, `weekdayLong`, `day`, `monthShort`, `monthLong`, `year`, `weekNumber`, `dayOfYear`), or a [pick](#items-found-in-a-list).
* A formatted binding: `fmt.time()`, `fmt.weekday()`, `fmt.day()` and `fmt.month()` format an instant (an RFC 3339 string, `$sun` or `clock.now`), in the time zone `zone` names when it does. `fmt.number(value, digits)` formats a number with 0 to 2 decimals, or as many as a field says, such as `sensor.field('digits')`. `fmt.until(value, { style, zero })` is the time left, such as "1 hr 5 mins", or "1 hr" with `style: 'largest'`; `zero` replaces the last minute. `fmt.option(ref)` names the option a choice setting has. The host uses the household's locale and 12- or 24-hour choice.
* Words that depend on data: `fmt.when(conditions, then, otherwise)`, with the [conditions](index.md) of a widget.

Every complication needs a plain `spoken` form for screen readers and a `short` form. The host shows `short` when the slot is too small, and with the [doc 27](https://linear.app/haku-displays/document/27-tile-states-widgets-own-content-host-fades-a8c014657684) fade when a binding has no value, so a slot is never blank. A complication is also unavailable while an input it needs has no report. Because `short` shows exactly when data is missing, it may only use literals, settings and `$clock`. A `short` that comes out empty, such as a name the Owner cleared, falls back to the title.

### Icon

`icon` is a Material Symbols name, an icon setting or a report's icon name, `weatherCondition(ref)` for the glyph of a forecast's condition, or `iconWhen(conditions, then, otherwise)`. One that names no icon draws none.

### Name and icon of a resource

Give the complication a text setting `label` and, for an icon, a setting `icon`. Studio fills them from the resource the Owner binds, as for a widget, and the Owner can change them.

### Items found in a list

`pick(name, list, where)` finds the first item that meets every condition, such as the next event. List it in `picks`, then read `item.<field>` and `count`, how many items meet them:

```ts
const calendar = input('calendar', 'calendar.events.v1', { multiple: { combine: { events: { by: ['start'] } } } })
const next = pick('next', calendar.all('events'), item => [{ field: item.start, after: clock.now }])

export default defineComplication({
  key: 'demo.next-event', release: '1.0.0', title: 'Next event', shape: 'inline', inputs: [calendar], picks: [next],
  content: {
    icon: 'event',
    text: fmt.when([{ field: next.count, above: 0 }], concat(next.item.title, ' ', fmt.until(next.item.start, { style: 'largest' })), 'No events'),
    spoken: concat('Next event: ', fmt.when([{ field: next.count, above: 0 }], next.item.title, 'none')),
    short: 'Events',
  },
})
```

A digit reads one place of a list, such as `forecast.daily.0.high`. An input may take several resources (`multiple`), as a widget's.

### Sample data

`preview: { at, zone, reports, settings }` is what Studio draws it with before a resource is chosen. Without it Haku makes up data for its inputs. `previewComplication()` in `@haku/contracts/widgets` resolves it.

### Limits are checked at worst case

Validation measures each text form with the widest value every part can take: a time is 8 characters ("12:58 pm"), a weekday 3, a day 2, a month 4 ("Sept"), a string field its longest enum value, a wait 14 (8 with `largest`), and a number the width of its bounds (6 characters when unbounded) plus its decimals. Of `fmt.when` the wider side counts. A text of any length, such as an event's title or a sensor's unit, doesn't count: at run time the host cuts the longest one to the room the rest leaves, so "Quarterly plannin… 2 hrs" keeps its time.

`worstCaseComplication()` in `@haku/contracts/widgets` returns that worst case as text. Faces measure their slots with it in step 2, and the lab Studio shows it under each complication.

### Tap

`tap: { action: input.action('name'), args }` runs one of the complication's own declared commands, with literal arguments, the same contract as a widget button. Displays don't run it yet.

## The `$sun` scope

`$sun.nextRising` and `$sun.nextSetting` are the next sunrise and sunset after now, and `$sun.rising` and `$sun.setting` today's, from the household location, calculated with the same solar code as Automatic appearance (`nextSun()` in `apps/server/src/v1/modules/displays/solar.ts`). They need no grant. Each is absent on a day the sun doesn't rise or set. Widgets can read `$sun` too, with more fields: see [Sun fields](graphics.md#sun-fields).

## What a face receives

The host resolves a complication with its own grants and hands the face only the result, from `resolveComplication()`: `shape`, `icon`, `text`, `label`, `spoken`, `short` and `unavailable`. A face never sees a complication's inputs.

The reference face that takes complications is the [watch face](../../../examples/widgets/watch-face.ts), with a `top` slot (text, one line) and a `bottom` slot (inline or text, one line). The built-in Full Pages have optional slots too, drawn by [`complicationRow`, `complicationColumn` and `complicationDials`](../../../examples/widgets/complication-line.ts): four on Stacked; three on Big date, Day dial, Date page, This week, Year, Words and Programme; two on Agenda, Day timeline, Serif date, Photos, Weather 1 and Weather 2. Weather 3 and Now playing take none. Haku's own complications are Sunset, [Outside temperature](../../../examples/widgets/outside-temperature.ts) and [24 more](../../../examples/widgets/complications).

A row tries its arrangements in turn with `alternatives`: every complication whole, then smaller or without the names, then with the readings cut short. `packages/renderer-react/visual/widget-page-complications.mjs` checks every page with its places filled, at their samples and at their longest, down to 590 × 384.

A row or column that holds only empty slots, and rules between them, is left out with its gaps and padding, so a page without complications keeps its own layout. In Studio each empty slot of the selected page shows Add.

## Page backgrounds

A page never draws a tile surface or a background of its own. Each page layout says what it wants behind its content with `background` (doc 35), and the host draws that in the page background's place, on pages, covers and in Studio alike. There is only ever one background, so the wallpaper is never under a widget's (HAK-569):

- `page` (the default): the page's wallpaper, or the display's when the page has none. The content draws bare on it and reads `$background.tone` (`light` or `dark`, from the wallpaper) to pick ink, like a bare tile. Clocks and the weather pages use this. Over a Photos background, `backgroundPhoto('image' | 'date' | 'place' | 'album')` reads the photo it shows now, for a caption, and `backgroundPhoto()` asks whether there is one. The Photo frame page does this when it has no photos of its own (HAK-548).
- `theme`: the plain theme canvas, near-black in dark and near-white in light. For alarms, the doorbell and other covers that must read at a glance.
- `shader(preset, { colors, speed })`: one of the wallpaper's Paper shaders (`meshGradient`, `grainGradient`, `warp`, `dotOrbit`). Now playing uses one in its artwork's colours.

A page that fills itself with its own photo (`artwork` with `photo('image')`) has the host draw that photo there too. These backgrounds crossfade between pages and hold still while pages move, like a page's own. Stale or unavailable data fades the content, never the background.

A shader lies on a gradient of its colours, so one that can't animate still shows them. Its `colors` are two to four hex colours, or come from one value, so any Full Page or cover can follow its data (HAK-461):

- `imageColors(ref)`: the host samples the image's four most prominent hues, as Now playing does with the cover art.
- `colorFrom(ref)`: the hex colour the value holds, ramped into shades like the key colour.
- `colorFrom(ref, { map: 'weather' })`: the host's colour for the value first, the same as the weather tint, so a weather page's sky follows the condition.

The host tunes them all to 22–42% lightness and at most 75% saturation, so white text always reads, and fades over 0.9 s when they change. Without colours, or until an image loads, it uses the key colour's ramp tuned the same way. Content on a shader draws in the dark theme. The shader holds still under reduced motion and Low power.

Studio shows the page's wallpaper picker only for `page`. For `theme` and a shader it shows who sets the background instead.

## Fitting pages to any display

A page renders at real size: its type and spacing are scaled only by the display zoom the Owner sets (75–200%), never by the screen's size. A 16 px caption is 16 px on the Pi, the iPad and a TV. What changes with the screen is which layout shows (docs 32 and 38).

The host sorts a page into a size class by the short side of its safe area, in CSS px divided by the display zoom: `compact` under 600 (the Pi's 860 × 480, a phone on its side), `regular` from 600 (the iPad's 1180 × 820, 1280 × 720, 4:3) and `expanded` from 960 (1920 × 1080 at 100%). `widgetPageSize(width, height, zoom)` gives the class.

Page layout keys can name a class, an orientation, or both: `page`, `page/landscape`, `page/compact`, `page/compact/portrait`. A display takes the layout for its class, then one without a size, then the next smaller class, preferring its own orientation at each step (`widgetLayoutFor`). Every page needs a compact layout, or one without a size, in each orientation (`PAGE_COMPACT_REQUIRED`), so it fits any display. Let a smaller class show less rather than shrink: drop a details column, show fewer hours. Use the same type sizes in every class: the class is picked after zoom, so larger type in a larger class would make a step up in zoom draw smaller (HAK-729). Scenes, charts and fill stacks grow into whatever room is left, which is how a clock's numerals get big on a TV.

The lab measures each layout a page shows at the smallest shapes of its class, 4:3 and wide, in both orientations: compact at 640 × 480, 844 × 390 and 590 × 384, regular at 800 × 600 and 1067 × 600, expanded at 1280 × 960 and 1707 × 960. A class that shows the same layout as the one below is skipped. 590 × 384 is the least room a page's zoom may leave (`fullPageRoom`): Studio doesn't offer a Full Page a zoom over 100% that leaves less. Scene text, which scales with its scene, must draw at 12 px or more there (`SCENE_TEXT_SMALL`). Studio previews a page at named display shapes (`widgetPagePresets`) and zooms with `?size=` and `?zoom=`, and shows the class; the lab Display uses its window.

## Diagnostics

| Code | When |
| --- | --- |
| `PACKAGE_KIND` | `kind` is missing or isn't `widget` or `complication`. |
| `COMPLICATION_SHAPE` | The shape is `value`. |
| `COMPLICATION_ICON` | An `inline` complication has no icon, or a `text` one has an icon. |
| `COMPLICATION_TEXT_REQUIRED` | `spoken` or `short` is missing. |
| `COMPLICATION_TEXT_LENGTH` | A text form can exceed its limit at worst case. |
| `COMPLICATION_SHORT_SCOPE` | `short` reads an input, a pick or `$sun`, or has conditions. |
| `COMPLICATION_INPUT` | An input asks for history or a calendar range. |
| `SCOPE_INVALID`, `FIELD_MISSING`, `FIELD_TYPE` | A binding reads another scope, a missing field, or a field of the wrong type. |
| `TIME_ZONE` | `zone` is no IANA time zone. |
| `ACTION_ARGUMENT` | `tap` names an undeclared command or wrong arguments. |
| `PAGE_COMPACT_REQUIRED` | An orientation has no compact page layout and none without a size. |
| `SIZE_PAGE_ONLY` | A tile layout names a size class. |
| `BACKGROUND_PAGE_ONLY` | A tile layout chooses a page background. |
| `PAGE_SURFACE` | A page layout asks for a tile surface. Pages show the wallpaper, the theme canvas or a shader (doc 35). |
| `PAGE_BACKDROP` | A page layout has a `backdrop`. Only tiles draw one; a page sets `background`. |
| `SCENE_TEXT_SMALL` | Measured: a page's scene draws text under 12 px at the smallest shape of a class. |

# Package kinds and complications

Every v3 package says what it is with a required `kind`. There's no default, so nothing is guessed from a package's shape. The plan is in [29 · Milestone 6 plan](https://linear.app/haku-displays/document/29-milestone-6-full-page-complications-and-covers-implementation-plan-725a38d00f7d) (step 1, HAK-259).

| Kind | What it has | Built with |
| --- | --- | --- |
| `widget` | Inputs, settings and footprint layouts. A Full Page widget will be a widget with a `page` layout (step 2). Any Full Page widget can also be a cover by declaring `presents` (step 5). | `widget()` |
| `complication` | Inputs, settings and grants like a widget, but no layouts: one `shape` and its `content`. A Full Page face shows it in a slot. | `defineComplication()` |

A complication can't be placed on a page by itself. The lab server refuses to publish one with `NOT_A_WIDGET`.

## Declaring a complication

```ts
import { concat, defineComplication, fmt, sun } from '@haku/sdk/v3'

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

The references are [Sunset](../../../examples/widget-v3/sunset.ts) (`inline`) and [Date](../../../examples/widget-v3/date.ts) (`text`, such as "Sat 12" with the label "Dec").

### Shapes

| Shape | Content | Text limit |
| --- | --- | --- |
| `inline` | A required icon and text. | 24 characters |
| `text` | Short text and an optional label. No icon. | 16 characters |
| `value` | Bars and rings. Reserved: validation refuses it until a later milestone. | |

The label is at most 16 characters, `short` at most 10 and `spoken` at most 120.

### Text

Each text form is a list of parts joined in order. Build it with `concat(...)`, or pass one part.

* A literal string.
* A binding: a string or whole-number field of the complication's own inputs, a setting, a `$clock` field (`shortTime`, `weekday`, `day`, `monthShort`, `hour`) or a `$sun` field.
* A formatted binding: `fmt.time()`, `fmt.weekday()`, `fmt.day()` and `fmt.month()` format an instant (an RFC 3339 string or `$sun`), and `fmt.number(value, digits)` formats a number with 0 to 2 decimals. The host uses the household's locale and 12- or 24-hour choice.

Every complication needs a plain `spoken` form for screen readers and a `short` form. The host shows `short` when the slot is too small, and with the [doc 27](https://linear.app/haku-displays/document/27-tile-states-widgets-own-content-host-fades-a8c014657684) fade when a binding has no value, so a slot is never blank. Because `short` shows exactly when data is missing, it may only use literals and `$clock`.

### Limits are checked at worst case

Validation measures each text form with the widest value every part can take: a time is 8 characters ("12:58 pm"), a weekday 3, a day 2, a month 4 ("Sept"), a string field its longest enum value or its `maxLength`, and a number the width of its bounds (6 characters when unbounded) plus its decimals. An unbounded string, such as a sensor's unit, can't be proved to fit and fails. The host still clips at run time as a last guard.

`worstCaseComplication()` in `@haku/contracts/v3` returns that worst case as text. Faces measure their slots with it in step 2, and the lab Studio shows it under each complication.

### Tap

`tap: { action: input.action('name'), args }` runs one of the complication's own declared commands, with literal arguments, the same contract as a widget button.

## The `$sun` scope

`$sun.nextRising` and `$sun.nextSetting` are the next sunrise and sunset after now, from the household location, calculated with the same solar code as Automatic appearance (`nextSun()` in `apps/server/src/v1/modules/displays/solar.ts`). They need no grant. Each is absent on a day the sun doesn't rise or set. Widgets can read `$sun` too, with more fields: see [Sun fields](graphics.md#sun-fields).

## What a face receives

The host resolves a complication with its own grants and hands the face only the result, from `resolveComplication()`: `shape`, `icon`, `text`, `label`, `spoken`, `short` and `unavailable`. A face never sees a complication's inputs.

A page lays out at the display's real size. Its type and spacing scale by `v3PageZoom(width, height, zoom)`: the household zoom times the smaller side ratio to the 1180 × 820 reference (portrait swaps the sides). On the Pi's 860 × 480 panel that is 58.5%, so a 16 px caption draws at about 9 px. Scenes fill their box at any size. The lab measures a page at the reference (75% and 100%), 16:9 (1280 × 720) and 4:3 (1024 × 768), in both orientations; Studio previews any of these and the Pi's shape with `?size=`, and the lab Display uses its window.

Three reference faces take complications in a `top` slot (text, one line) and a `bottom` slot (inline or text, one line): the [watch face](../../../examples/widget-v3/watch-face.ts), the [Weather station](../../../examples/widget-v3/weather-station.ts) and the [Typography clock](../../../examples/widget-v3/typography-clock.ts). The Typography clock draws its numerals as scene text, so they scale with the display past the text size cap: hours in a palette `ink` that stays white on dark and near-black on light, minutes in the key colour, Google Sans Flex at weight 860 and width 40.

## Diagnostics

| Code | When |
| --- | --- |
| `PACKAGE_KIND` | `kind` is missing or isn't `widget` or `complication`. |
| `COMPLICATION_SHAPE` | The shape is `value`. |
| `COMPLICATION_ICON` | An `inline` complication has no icon, or a `text` one has an icon. |
| `COMPLICATION_TEXT_REQUIRED` | `spoken` or `short` is missing. |
| `COMPLICATION_TEXT_LENGTH` | A text form can exceed its limit at worst case. |
| `COMPLICATION_SHORT_SCOPE` | `short` reads an input, a setting or `$sun`. |
| `COMPLICATION_INPUT` | An input asks for history or a calendar range. |
| `SCOPE_INVALID`, `FIELD_MISSING`, `FIELD_TYPE` | A binding reads another scope, a missing field, or a field of the wrong type. |
| `ACTION_ARGUMENT` | `tap` names an undeclared command or wrong arguments. |

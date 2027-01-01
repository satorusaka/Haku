# Widget SDK · UI Foundations

**Contract** · Accepted in [ADR-042](../../decisions/ADR-042-widget-sdk-v3.md). The tables pair normative requirements with observable conformance vectors. These describe the intended system, not shipped capabilities. TypeScript spelling is illustrative. JSON is the interchange boundary. Vectors apply to authors, Studio and Display unless the gate specifies a narrower audience.

| Contract | Implementation checks |
| --- | --- |
| [Package and expressions](#package-and-expressions) | HAK-187, HAK-188, HAK-192 |
| [Layout and environment](#layout-and-environment) | HAK-189, HAK-191, HAK-194, HAK-195 |
| [Semantic controls](#semantic-controls) | HAK-193, HAK-182, HAK-197 |
| [Validation and publication](#validation-and-publication) | HAK-188, HAK-190, HAK-196, HAK-198 |

## Package and expressions

### P1 · Readout wire fixture

```json
{"formatVersion":1,"kind":"widget","key":"demo.readout-fixture","release":"1.0.0","title":"Readout","inputs":{"sensor":{"capability":"sensor.number.v1"}},"settings":{"label":{"kind":"text","label":"Label","default":"Room"},"digits":{"kind":"number","label":"Decimals","default":1,"min":0,"max":6,"step":1}},"layouts":[{"footprint":"1x1","root":{"type":"value","value":{"ref":"sensor.value"},"unit":{"ref":"sensor.unit"},"digits":{"ref":"sensor.digits"},"fallback":"—"}},{"footprint":"2x1","root":{"type":"row","children":[{"type":"text","text":{"ref":"$settings.label"},"role":"label"},{"type":"value","value":{"ref":"sensor.value"},"unit":{"ref":"sensor.unit"},"digits":{"ref":"$settings.digits"},"fallback":"—"}]}}]}
```

The package under examples/widgets/readout.ts demonstrates visual parity. This smaller package is an independent wire fixture for [HAK-187](https://linear.app/haku-displays/issue/HAK-187) and [HAK-192](https://linear.app/haku-displays/issue/HAK-192).

```ts
import { type WidgetRef, input, label, numberSetting, row, setting, textSetting, value, widget } from 'haku-sdk/widgets'

const sensor = input('sensor', 'sensor.number.v1')
const settings = {
  label: textSetting('Label', 'Room'),
  digits: numberSetting('Decimals', 1, 0, 6),
}
const reading = (digits: WidgetRef) =>
  value(sensor.field('value'), { unit: sensor.field('unit'), digits, fallback: '—' })

export default widget('demo.readout-fixture', '1.0.0', 'Readout', [sensor], {
  '1x1': reading(sensor.field('digits')),
  '2x1': row(label(setting(settings, 'label')), reading(setting(settings, 'digits'))),
}, settings)
```

| ID | Requirement | Conformance vector |
| --- | --- | --- |
| P1 | Builders execute only during authoring. Emit deterministic JSON and keep the source map separate. A template expands to ordinary nodes. | Build twice from a clean consumer. Compare bytes and digest, then normalize the hand-authored fixture and compare trees. Renaming the key has no visual effect. No private SDK imports, runtime functions or template IDs. |
| P2 | Require the seven root fields above in normalized output. Key is namespaced, release is immutable SemVer per key. An input is required unless marked `optional: true` (a calendar range input from `calendarInput` is optional unless `required`). An input may take `multiple: { max }` (2–32) resources: `calendar.range.v1` combines them into one report ([calendar](calendar.md)); any other capability reads them as a list of entries ([list inputs](list-inputs.md)). Empty inputs and settings use objects. Optional asset and palette collections default empty. | Reimport identical bytes idempotently. Reject changed bytes at the same key and release. Reject a missing required resource at binding. An absent optional input yields unavailable state, except an unbound optional calendar range, which reads as known and empty. |
| P3 | Layouts are nonempty with unique explicit grid footprints: one size (`4x2`), a range (`4x4..6x8`, every size from 4 to 6 columns and 4 to 8 rows, [doc 36](https://linear.app/haku-displays/document/36-range-layouts-direction-06e6a270116d)), a list of either (`4x2, 6x3, 8x3`, HAK-814) or `page`. A list keeps one layout to the sizes it looks right at; it is stored once, and Studio offers only those sizes. A placed tile has one exact size and shows the one layout that covers it. No two layouts cover the same size, an exact size inside a range included (`FOOTPRINT_OVERLAP`); a range runs from its smaller corner to a larger one, and a list names each size once. When an update drops a size a tile has, the tile shrinks to the largest size left that fits inside it. A range layout uses what adapts to room (fill, flex, `fitList`, `columns`, `alternatives`, `scaleToFill`); type keeps its size. The fit check, catalog and skeleton boards draw a range at its corners and a list at each size. Resolve exact footprint and active variant. Missing `ambient` or `interactive` tree falls back to `root`. | P1 renders root in ambient. Duplicate 2x1 and placement at 4x4 fail. The declared 1x1 succeeds. `'3x2..8x3'` serves 5x3; adding `'4x3'` fails with FOOTPRINT_OVERLAP. |
| P4 | Settings declare kind (text, number, toggle, choice, icon: one Haku icon the Owner picks, shown by an icon node as `name: $settings.<key>`, list: the options the Owner shows and their order, or optionIcons: an icon per option), label and typed default. Apply validated instance overrides only. References use `$settings.name`, input alias plus report path, or reserved lexical scope. | Declare a text label with default Room. Override to Hall and check Hall in both hosts. Reject boolean override or unknown key. |
| P5 | Values are literals, `{ref}` paths or closed `{op,args}` expressions. A `when` list holds when all its conditions do: `equals` (or `not`), `includes`, `present`, `above` and `below` (a number or another numeric field, either negated with `not`), `after` and `before` (a time later or earlier than another, usually `$clock.now`; a whole day is its midnight in its report's time zone, and a missing time is neither; HAK-705), `among` (the field is one of the words in a text, usually a text setting the Owner types such as favourite services "858, 85": split on commas, semicolons and spaces, compared without case, negated with `not`; `among(field, setting(settings, 'favourites'))`, HAK-346), and `{ any: [...] }`, which holds when one of its field conditions does (HAK-291). A path may name a list's item by its position, one digit, such as `zone.fanModes.0`: `present` on it holds only while the list has that many items, so an empty list reads as absent (HAK-366). Resolve the innermost item and index in bounded collection bodies, group key in headings, remaining count in list footer, control state in styles and read-only environment values in their supported scope. Reject shadowed reserved aliases and out-of-scope references. | A row may read `$item.title`. At root it fails with SCOPE_INVALID. Reading `$control.actual` outside a style fails. Missing required scalar needs a guard, fallback or a defined unavailable state. |
| P6 | Closed `type` dispatch starts with `row` and `column` containing ordered children, `text` reading a string and optional semantic role, and `value` formatting a typed scalar with optional unit and fallback. Expand the accepted set only when every gate supports it. | Render P1 with 22.8 °C, zero and a negative value. Absent unit omits the suffix. Missing report uses the fallback. An invalid report with null required value is quarantined, distinct from a valid zero. |
| P7 | UI extensions include `grid`, `fitList`, `pager`, `disc`, `rule`, `progress`, `more`, `button`, `toggle`, `range`, `stepper` and `choice`. Use ordered modifier records with an `op` discriminator. Controls use an action object with `input` alias and `name`. A numeric control identifies its value argument through `arg`. | A range for `{ "input": "light", "name": "setLevel" }` maps `arg: "level"` to the declared integer. Reject an unrecognized node or action argument even when its branch is currently hidden. |
| P8 | A widget may carry a `preview` (SDK `preview(widget, sample)`, [doc 30](https://linear.app/haku-displays/document/30-widget-previews-and-loading-skeletons-direction-810635a1d1a2), HAK-278): a made-up sample report per input, setting values, and per-footprint samples under `footprints` that replace the reports and settings they name. It pins its moment as a local `at` (`YYYY-MM-DDTHH:MM:SS`) in `zone`, default `2026-12-12T10:09:30` in UTC. Samples are checked like real reports (the capability schema, then the history or calendar rules) and count toward the package bytes. An input with no sample draws one generated from its report schema (empty for history and calendar inputs) and gets the `PREVIEW_MISSING` hint, which never blocks publishing. The lab catalog, the catalog board (`node dev/widgets/catalog.mjs`) and `haku preview <folder|widget.ts|json> [--registry …]` draw it with the renderer's `WidgetPreview`, inert and pinned to the preview's moment (HAK-279); previews never hold household data. | A sensor sample `{ value: 'warm' }` fails with REPORT_INVALID at `/preview/reports/sensor/value`. A sample for an undeclared input fails with PREVIEW_UNKNOWN_INPUT, a reversed history window with HISTORY_SPAN. Readout without a preview validates, warns PREVIEW_MISSING and draws a generated reading. |

## Layout and environment

| ID | Requirement | Conformance vector |
| --- | --- | --- |
| L1 | The host resolves usable bounds, pitch, zoom, orientation, direction, appearance, key colour, curated font assets, locale, zone, first weekday, hour cycle, units, time, activity, power and motion. Both hosts plan from equivalent snapshots and invalidate affected measurements on changes. | Pin time, fonts, report and registry. Compare Studio and Display at 75% and 100%, English and Japanese, light, dark and tinted. Changing zone updates local day. Hidden consumers release clock subscriptions. |
| L2 | Use semantic type defaults with author choice of curated family and bounded weight, tracking and line height. Measure after font resolution. Preserve brand paints in full colour and substitute marked roles with key-colour tones in tinted mode. Keep state cues independent of colour. | Test two families and two key colours. Switching back restores original palette. Reject external fonts. Focus and errors stay distinguishable in reduced mode. |
| L3 | Modifiers wrap in chain order. Offer constraints from outside in, measure inside out. Background and clip leave size unchanged. Decorations inherit base bounds, never resize the base or add controls. | Padding 6 around 80×20 paints 92×32 when background follows padding and 80×20 when it precedes padding. Width 100 followed by padding yields 112, reversed yields 100. A 16-square badge inset 4 in a 96-square base starts at (76,4) in LTR. A final clip includes it. |
| L4 | Align first baselines using maximum ascent and descent. Allocate fixed and intrinsic tracks first, then share the remainder among flex tracks by weight, as CSS `1fr`: a flex track whose content can't get as small as its share keeps its content's minimum and the others share the rest; a cell across several flex tracks spreads its minimum over them by weight (HAK-455). A list with `fit` adds no minimum of its own. Resolve ordered span deficits before final allocation. Reject overlaps, cyclic sizing and impossible constraints. | In 300 with two 6 gaps, fixed 40 and intrinsic 68, remaining flexible width is 180. Last two tracks span 254. Compare fractional placements at narrow zoom. |
| L5 | Try ordered alternatives. Remove optional groups before preferred ones, reverse source order by default. Keep required semantic roles and actions. Bound retries and preserve readable values. | With a long subtitle and required value, drop the subtitle first. Exhausted attempts give FIT_BUDGET. Definite required overflow blocks known targets. Unexpected runtime overflow gives a labelled safe fallback. |
| L6 | Filter, deduplicate and stable-sort before grouping. Fit a prefix of complete rows, keeping heading and first row together. Reserve measured footer when needed. Only display an exact hidden count for a complete matching source. | At 120 usable pixels, four 22-pixel events with 16-pixel headings and a 16-pixel footer show four events with one heading or two with four headings. At 90 pixels show two or one respectively. Unknown coverage never produces a fabricated total. Test a second non-calendar list. |
| L7 | Tiles default to the regular 14 px inset; `tight` (8) and `loose` (20) are chosen on purpose, and capsules add 2. A `bleed` modifier lets one child reach the tile edge on chosen sides while its siblings keep the inset; the tile still clips to its shape. A layout `backdrop` fills the whole tile under the content. Default type roles follow the v2 ramp. Off-guideline values publish, with hints. See [Spacing and type](#spacing-and-type). | Grid of 40, 68 and flex with 6 gaps in a 316 tile spans 242. A full-tile bled range starts at (0,0) and keeps its corner chip 14 in. A bled chart keeps axis and status text at the inset. |
| L8 | Widgets own how their content and states look; the host draws no dots, badges or status labels. When a required input is stale or unavailable (a history report past `freshUntil` counts as stale), the host fades the tile's content and rim to 45% and gives screen readers the status, for example "Stale, updated 15:42". Optional inputs never fade the tile, and widgets add no fade of their own. A read-only `$status` scope offers `stale`, `unavailable` and `asOf` for the widget's required inputs and under `$status.inputs.<alias>` for each input; `when` and text may use it (SDK `status(key, input?)`). One exception keeps v2's command feedback (HAK-365): when a command fails, `$status.message` holds the host's words ("No reply", "Failed", at most 32 characters, from an `onIntent` rejection that carries a `tone`) and `$status.tone` is `warning`, `danger` or `neutral`, until the tile sends another command. The built-ins show the words in their state line in place of the state; the host leads that text with a dot in its tone, and marks the corner of a layout that doesn't show `$status.message`. An unbound input is Studio setup, never a tile state. See Linear doc 27. | A stale required sensor fades with `data-faded` and speaks "Stale, updated HH:MM"; an unavailable optional input does not fade. A stale chart keeps its "Updated" note without dimming its plot. `$status.fresh` and `$status.inputs.<undeclared>` fail with FIELD_MISSING. |
| L9 | While a bound input waits for its first report the host draws a loading skeleton from the widget's own layout and preview ([doc 30](https://linear.app/haku-displays/document/30-widget-previews-and-loading-skeletons-direction-810635a1d1a2), HAK-282): text and values read from waiting inputs (and `$clock`, `$sun`) become rounded bars the width of the preview's words, device icons, images, scenes, charts and progress become rounded blocks, every data field in a waiting input's list is a bar, words shown because a waiting value equals or passes something are bars, and controls draw unlit with no fill or gradient. Literals, settings and host scopes stay. Nothing shows for the first 300 ms; once shown a skeleton stays at least 300 ms and the data fades in. One shimmer sweeps the whole screen (fixed background), still under reduced motion and low power. After 10 s with no report the input counts as unavailable and the doc 27 fade takes over. A layout that reads `$status.loading` (or `$status.inputs.<alias>.loading`) draws its own loading look and gets no redaction; `redact: false` on a node (SDK `unredacted(node)`) keeps it as drawn, for example a brand mark. Screen readers hear "Loading". A display keeps each binding's last ready report and when it arrived (`reportCache` in `@haku/browser/widget-lab`, HAK-283): a binding with no report yet draws its cached one, faded as stale, and a display that restarts draws its last revision that way while it connects; a skeleton shows only when nothing is cached. | `node dev/widgets/skeletons.mjs` draws every built-in waiting, checks the phase is `waiting` at 60 ms and `skeleton` after 450 ms, then delivers data and checks the reveal; `--video` records the shimmer. `redact: true` fails with INVALID_SHAPE. |

## Spacing and type

This implements [doc 24 · Widget spacing and type guideline](https://linear.app/haku-displays/document/24-widget-spacing-and-type-guideline-e43bda0dda94).
It is a soft guideline: nothing here blocks validation or publishing.

| Inset | Tile | Capsule | Use for |
| --- | --- | --- | --- |
| `tight` | 8 | 10 | Dense or very small faces, such as a 1×1 reading |
| `regular` (default) | 14 | 16 | Everything else |
| `loose` | 20 | 22 | Calm faces such as a large clock |

- A layout declares its tile shape: `shape: 'capsule'` (SDK: `'4x1': capsule(root)`) or `standard`, the default. Only a
  one-row or one-column footprint (or a range that stays one row or one column) can be a capsule, and 1x1 is a circle; anything else fails with `CAPSULE_FOOTPRINT`.
  The shape is per layout, so a widget can be a capsule at 4x1 and a card at 4x2. The renderer never infers it from the
  root node, and the capsule inset allowance follows the declared shape.
- A `text` setting takes at most 512 characters unless it declares `maxLength` (1–4096, SDK
  `textSetting('Body', '…', { multiline: true, maxLength: 512 })`); Studio's field stops at it and the server rejects a
  longer value (HAK-354).
- A package may declare one `hourCycle` setting (SDK `hourCycleSetting('Clock')`): `auto` follows the household's Time
  format, `h23` or `h12` sets this widget's clock. See [Clock fields](graphics.md#clock-fields).
- A package may declare one `background` setting (SDK: `background: backgroundSetting()`, default on). With it off the
  tile is bare: no fill, rim, blur, shadow or capsule clip, and no `backdrop`; the content keeps its inset, its text is
  white over a soft shadow on a shader or an image, dark on a light solid colour, and follows the theme without a page
  background (`env.backdrop`). The host shades a light shader or image behind it and draws the key colour as a pale
  tint (HAK-827). Read `$surface.bare` (SDK: `surface('bare')`) to
  adjust the face. A brand surface or backdrop on such a package gets the hint `GUIDE_BARE_HIDDEN`; a second background
  setting fails with `BACKGROUND_SETTING`.
- A package may declare one `color` setting (SDK `colorSetting('Colour', 'teal')`, P-HAK-18): the Owner's colour for the
  widget, the household's key colour (`key`) or a categorical colour. The host paints the widget's accent with it. A
  second one fails with `COLOR_SETTING`. See [Owner settings](charts.md#owner-settings).
- A `value` with `magnitude: true` shows a number without its sign, such as a change beside an arrow that already says
  which way it went.
- Concentric corners: `clip('concentric')` rounds a node to its container's corner minus its inset (its distance to
  the container's nearest edge), the same on every corner, so a cover inset from three edges is rounded alike on all
  four; a node flush with an edge (bled) follows the container per corner instead. Floor 4, in the tile's corner shape (squircle, or fully round inside a capsule, following
  the continuous outline). The container is the nearest concentric ancestor, else the tile, so a well with padding
  passes a smaller corner to the chip inside it. Put the clip before a `bleed` so the bled box is what gets rounded: a
  band bled to the bottom gets the tile's own corner there. On a bare tile every concentric corner is the floor. A
  top-level scene group with `clip: 'tile'` is clipped to the same shape at the scene's box (one clip use; `tile` can't
  name an authored clip, and the group can't be moved, turned or nested). A literal clip radius within 2 of the
  concentric corner at the root gets the hint `GUIDE_CONCENTRIC`.
- An `icon` setting (SDK: `icon: iconSetting('Icon', 'device_thermostat')`) lets the Owner pick any Material Symbols
  Rounded name in Studio's icon picker; the default must be one. An `icon` node draws it by ref:
  `icon(setting(settings, 'icon'))`. A ref that reads a name that isn't a Material Symbol draws an empty box, so the layout
  holds. The server sends displays the drawing ([ADR-037](../../decisions/ADR-037-split-icon-system.md), HAK-305).
- A `list` setting (SDK: `listSetting('Options', control.field('modes'), { max: 16 })`) holds the options the Owner shows,
  in their order, up to `max` (16 at most); Studio draws Shown and Hidden lists to drag between (HAK-352). `options` is a
  declared input's list of strings, or fixed `{ value, label, icon? }` options, which `offeredBy` (an input's list)
  narrows to what the device offers (Climate's mode chips). A list from an input may default to null, which follows the
  device's options and order; fixed options need a default list of them. An `optionIcons` setting (SDK:
  `optionIconsSetting('Icons', control.field('modes'))`) maps options to Material Symbols, one picker per option the
  device reports. A source that isn't a declared input's list of strings fails with `SETTING_OPTIONS`; a value with
  duplicates, too many items, an option outside fixed ones or an icon that isn't a Material Symbol with `INVALID_SETTING`.
- A choice (tile or drawer row) reads them through `owner`: `owner.order` names a list setting, so the choice shows the
  options it names that `options` holds, in its order, and hides the rest (all of `options` while it is null);
  `owner.icons` names an optionIcons setting, whose icons come before the device's and the author's. Anything else fails
  with `OWNER_SETTING`. `exclude` leaves options out, such as a climate unit's `off`, which its power switch covers.
  `appearance: 'chips'` draws v2's round mode chips instead of segments: a button per option with its glyph (its name
  without one), the current one on the selected disc and always shown, taking the last chip's place past `limit`.
- Set a layout's `padding` to a name. A number still works, and the hint `GUIDE_INSET` names the nearest inset.
- `modify(node, bleed(sides))` takes `all`, `horizontal`, `vertical`, `top`, `bottom`, `leading` or `trailing`. Chain two
  bleeds for two sides, for example `bleed('horizontal'), bleed('bottom')` for a trend along the bottom. A bled chart
  keeps its legend, axis labels and status text at the inset; only the plot reaches the edge. Bleed is for graphics, media
  and controls. Text that bleeds gets `GUIDE_TEXT_BLEED`, and `padding: 0` gets `GUIDE_EDGE`.
- `frame('fill')`, or `frame({ width: 'fill' })` / `frame({ height: 'fill' })`, takes all the room the parent offers on
  that axis, like SwiftUI's `.frame(maxWidth: .infinity)`: a grid cell, or a share of a stack beside other filling
  children. The modifiers before it and the node stretch to the filled box, so a tile built from `padding`, `background`
  and `clip` fills its cell: `modify(content, padding(20), background('surface'), clip(24), frame('fill'))` (HAK-455).
- `frame({ maxWidth: '50%' })` is the most of its stack's width a node may take, a whole percentage. A picture with an
  `aspect` in a row is as tall as the row; with a `maxWidth` it stops there, keeps its ratio and is centred in the row's
  height, so the words beside it keep their room on a squarer page (HAK-749). Put it after `clip`.
- Offered width ([doc 37](https://linear.app/haku-displays/document/37-offered-width-text-that-always-fits-its-stack-0f3ff4f3c66f)):
  every stack offers its children its own width, and text never grows past it. Text, words in a value (a date) and a
  number's unit shrink to what they are offered: text ends in an ellipsis, a unit drops out whole ("3,000 K" becomes
  "3,000"), and digits never shrink. When a row runs short, the lowest `layoutPriority` gives way first: text from data
  is 0, words the author wrote ("Off", a " · " separator) and units are 1. Icons, numbers, controls, pictures, scenes and
  nodes with a set `frame` width keep their size. Optional and preferred content keeps its width too and drops out whole
  when it doesn't fit, before a unit is dropped. No `frame({ width: 'fill' })` is needed to make a name truncate. A
  `fitList` or `repeatList` takes at most the width it is offered too, so its rows truncate in any stack (HAK-628).
- Pictures in `columns` (HAK-624): a picture with an `aspect` is as wide as its column, and when the tile is short it
  gives up height and keeps its ratio, so the title under it stays. `columns(source, { item: item => stack({ axis:
  'vertical', gap: 4 }, image(item.poster, icon('movie'), 'Poster', 2 / 3), text(item.title, 'caption', { lines: 1 })) })`
  needs no `frame`. In a stack that is only as wide as its content, such as an item of a horizontal `repeatList`, a
  picture needs a `frame` width, and the fit check says when it has none.
- `layoutPriority(n)`, a whole number from -3 to 3, changes how soon a node gives way, as SwiftUI's: give a short status
  `layoutPriority(1)` and the name beside it truncates first. `fixedSize()` keeps a node at its natural width whatever
  it is offered, and nothing inside it shrinks; if it can't fit, the fit check reports it. Neither draws anything, so
  both may follow `scaleToFill`. Content inside `scaleToFill` never gives way: it scales instead.
- Bars and rules have no size options of their own: they take their size from a `frame`, as a SwiftUI shape fills what
  it is offered (HAK-456). `frame({ height: 10 })` makes a `span` or `progress` bar 10 thick; on a `rule` it sets a
  horizontal rule's weight, or a vertical rule's length. Across the axis the frame leaves alone, the bar still spans its
  row or column. Text and icon sizes stay type sizes.
- `modify(node, scaleToFill({min, max, align, vertical}))` grows the node into all the room its stack gives it, on both axes, and
  scales everything inside it (type, gaps, frames, scenes) by one factor, the largest from `min` (default 1) to `max`
  (default 4) at which it fits. Author the node at its smallest size: a clock's digits then fill a 2×2 and a 6×3 alike,
  and follow the real tile on every display (doc 36). AM/PM beside a time counts toward the fit. `align` (`start`,
  `center`, `end`) places it across the room and `vertical` down it (both default `center`). It must be the node's last modifier and can't
  sit inside another (`SCALE_TO_FILL`). Grid fixed tracks inside it don't scale.
- `overlay(content, anchor, inset)` draws content over a node without taking layout space: at a corner (`topStart`,
  `topEnd`, `bottomStart`, `bottomEnd`, `inset` in from it) as decoration, or beside the node (`trailingTop`,
  `trailingBottom`, `inset` past its trailing edge, aligned to its top or bottom) as readable content, such as AM/PM next
  to a time. With `trim: 'cap'` on both, `trailingTop` lines the mark up with the cap top. The node keeps its place
  whether or not the overlay shows, so a 12-hour time doesn't shift. Leave room for it: the fit check reports it once it
  leaves the tile.
- `over(content, {inset, each, behind})` draws content over the node at the node's own size, or larger with a negative
  `inset` (HAK-735). `each: 'line'` draws it over each line of the node's text, at the size of that line, where a scene
  reads `sceneLine.index` and `sceneLine.count`; elsewhere those fail validation (`SCOPE_INVALID`). It is decoration.
- A layout's `backdrop` is any node drawn under the content across the whole tile, for artwork, a gradient or a full-tile
  chart. It takes no input and is checked like decoration.
- Text levels set emphasis apart from the role: `level(node, 'primary' | 'secondary' | 'tertiary')`. Tertiary is
  quieter than secondary, for notes such as "No more events", and is derived from secondary in every paint. Icons take
  a level too, so an icon standing in for a word (a loop arrow for "Loop") sits in the same ink as the words beside it.
- `paint(node, name)` colours a text, value or icon instead of its level: `'accent'` is the key colour at full strength (the
  `accent` flag mixes it towards the ink for small labels), `accentSecondary` is the key in a secondary tone (the key mixed with the secondary ink,
  such as a month beside its weekday), any other name is a palette colour.
- In light themes the host darkens a bright key colour to OKLCH lightness 0.48 with the same hue (as v2 does for accent
  text), so key-coloured text and marks stay readable on light tiles. `$env.keyColor` is that themed colour.
- Type roles fill in what an author leaves out: text is `body` (sans 13) unless given a role; `caption` is mono 11
  uppercase in the secondary colour (10 in dense list rows); `name` (also `title`) is sans 14 Medium on one-row or
  one-column tiles and 16 Medium elsewhere; `label` is sans 13 secondary. A value's `scale` of `s`, `m` or `l` is sans
  Light 24, 32 or 40. An author's own size, weight or family always wins. A size within 2 px of the ramp but not on it gets
  `GUIDE_TYPE_SIZE`.
- `guidelineHints(manifest)` in `@haku/contracts/widgets` returns these hints as warnings. The CLI prints them to stderr, the
  development server returns them with a successful import, and the Studio widget lab lists them beside Publish.

## Type

The runtime draws widgets in three curated variable fonts. A family is a design of one of them, the way SF has default,
rounded, serif and mono designs. Widgets cannot bring their own fonts. Studio's own interface uses Geist.

| `family` | Font | Weight | Width | Roundness | Optical size |
| --- | --- | --- | --- | --- | --- |
| `sans` (default) | Google Sans Flex | 1–1000 | 25–151 | 0–100, default 0 | 6–144 |
| `rounded` | Google Sans Flex | 1–1000 | 25–151 | 0–100, default 100 | 6–144 |
| `serif` | Fraunces | 100–900 | none | none | 9–144 |
| `mono` | Google Sans Code | 300–800 | none | none | none |

- `weight` is a name (`thin` 100, `light` 300, `regular` 400, `medium` 500, `semibold` 600, `bold` 700, `heavy` 800,
  `black` 900) or a whole number in the family's range. A named weight outside a family's range draws at its nearest
  end; a number outside it is `FONT_AXIS`.
- `width` is a name (`compressed` 50, `condensed` 75, `normal` 100, `expanded` 125) or a percentage from 25 to 151. Only
  `sans` and `rounded` have a width axis; width on `serif` or `mono` is `FONT_AXIS`.
- `roundness` is a name (`none` 0, `soft` 50, `full` 100) or a whole number from 0 to 100, on `sans` and `rounded`
  only; on `serif` or `mono` it is `FONT_AXIS`. `rounded` is the same font as `sans` with roundness 100, so
  `{ family: 'rounded', roundness: 40 }` and `{ roundness: 40 }` draw the same. Use an in-between value when full
  roundness is too soft, as the Stacked clock does at 40.
- Optical size belongs to the host. HTML text gets it from its font size; scene text gets it from the size it is drawn
  at, so a numeral scaled up with its scene gets the display cut. Roundness shows most at heavy weights.
- Figures are always lining. `numerals: 'tabular'` gives every digit the same advance, so a changing number does not
  shift and columns line up; `'proportional'` spaces them for reading. Values and text bound to data default to
  tabular, and literal text to proportional. Set `numerals` only where the default is wrong, such as a static column
  of figures. Fraunces has no tabular figures, so a serif number that updates shifts as it changes and gets the hint
  `GUIDE_SERIF_FIGURES`. Use the serif for words and titles, and sans or mono for numbers that change.
- `trim: 'cap'` trims a text or value box to the top of the capitals and the baseline, so a big numeral fills its
  space from digit top to baseline and the things beside it line up with the ink, like iOS StandBy. Trimmed text has no
  leading (`TYPE_TRIM`). Lowercase letters, descenders and accents draw past the trimmed box, so a literal with them gets
  `GUIDE_TRIM_INK`. Rolling digits in trimmed text still roll inside their full line height, so nothing is cut mid-roll.
  Text and value sizes go up to 200.
- `leading: 'tight'` sets sized text on a 1.1 line height. All text keeps room for its ink above and below its box
  (0.15 em, or 0.12 em when it can take several lines), so a descender on the last line or an accent on the first is
  drawn whole; that room hangs into the neighbours and does not take layout space.
- `tracking` is `tight` (−0.02 em, for big numerals), `normal`, `wide` (0.04 em) or `wider` (0.12 em, for spaced
  capitals such as a month header).
- `italic: true` draws Fraunces and Google Sans Code in their true italics and slants Google Sans Flex by 10° on its
  slant axis.
- `caseForms: true` turns on OpenType case-sensitive forms: colons, dashes and brackets move up to sit centred on
  figures and capitals, as in `10:42`. Use it for times and all-caps text.
- Changing family, weight, width or roundness snaps. Fonts never animate between axis values.
- The same `family`, `weight`, `width`, `roundness`, `numerals`, `italic` and `caseForms` apply to text nodes, values, value units and scene text.

## Semantic controls

| ID | Requirement | Conformance vector |
| --- | --- | --- |
| C1 | The server validates registered delivery and feedback pairs against grants and provider constraints. Default to release plus confirmed when safe. Disclose fallback and disable when no safe pair exists. The style cannot change the pair. | Test release and continuous against both confirmed and optimistic feedback under two capability names. Identical policy gives identical intent logs. Reject author-controlled rate or policy in style. |
| C2 | Expose read-only actual, target, draft, effective value, pending, disabled and error. Actual comes exclusively from authoritative reports. Acknowledgement alone cannot create an actual value. | During 20→40→70 dimming show draft 70. A confirmed report at 40 followed by rejection restores 40. Ignore obsolete acknowledgements. Reconnect at 55 without resending. |
| C3 | Rate-limit and coalesce to one in-flight request and one latest pending value per action stream. Flush final distinct permitted value on release. Discard unsent work on cancel, stale state, revocation, navigation or disconnect. Server checks every command. | Simulate rapid drags, tap versus drag and level zero. Revoke before release and verify no send. Studio has simulated intents only. No physical device commands in development. |
| C4 | All semantic controls permit bounded visual content. The host owns focus, accessible names and values, keyboard, gestures, repeat and feedback. Preserve 44 CSS px touch expansion independently of scaled layout. A `more` button opens the widget's host-drawn drawer (ADR-039); the drawer's rows are data, checked as the controls of the same name. A `choice` picks one string from a list its input reports (HAK-294): the host draws flush segments with the current one lit, as v2's segmented control, shows the first `limit` in list order, and names each option from the device's `reported` maps, then the author's `labels` and `icons`. Its command takes the option as its one string argument, and its value, options and names read that command's input. A drawer choice row is checked as a `choice`. A layout has at most one `more`, never inside a control style or repeated content, and only a widget with a `drawer` may place one. | At 75% zoom check an independent five-target row. Open and close Media's More drawer with the keyboard and check focus restoration. Exercise the Climate stepper at limits and reuse its visual content for another numeric control. Reject an interactive child inside a style. |

## Validation and publication

| ID | Requirement | Conformance vector |
| --- | --- | --- |
| V1 | Check format independently from release, transport API and capability identifiers. Verify mutual feature support before payload delivery. | P1 accepts a v1 capability. Format 2 fails with WIDGET_FORMAT_UNSUPPORTED at `/formatVersion`. Missing handshake or incompatible renderer gives CLIENT_UPDATE_REQUIRED before delivery. |
| V2 | Bound bytes before decoding and expansion. Reject duplicate keys, unknown fields, unsafe assets, nonfinite input, unsupported operators and unbounded nested work. Check arithmetic for overflow. | Add an extra property to P1 and expect UNKNOWN_FIELD. Try nested repeat products beyond the configured profile. Reject before allocation with COST_LIMIT and the contributing path. |
| V3 | Infer scalar and list element kinds, units, nullability and action argument domains against the installed registry. Check static declarations at authoring and import, then effective mappings and supported actions at binding and publication. | Reject `sensor.missing` with FIELD_MISSING. A typed consumer requiring instants and numeric values rejects calendar titles with FIELD_TYPE. Distinguish LIST_REQUIRED, UNIT_MISMATCH, NULL_POLICY_REQUIRED and ACTION_ARGUMENT. A typed empty list remains valid. |
| V4 | Every gate returns stable phase, code, severity, footprint where applicable, JSON pointer and remedy. Include expected and actual for semantic failures. Keep source locations separate. | CLI, Studio and server given identical inputs and gate agree on the failure at `/layouts/1/root/children/1/value` when P1 reads an undeclared field. |
| V5 | Check fit at build time, not at publish (Jimmy, 17 Dec 2026): every layout at all known orientations, variants and zooms, from preview data and from that data at its longest, in the checked-out renderer and fonts ([production](production.md#fit-is-checked-at-build-time)). Recheck grants and aggregate page costs at publish. | A new built-in finding fails CI. The SDK CLI prints an extension's findings as warnings and still builds. A publish never measures and never fails with REQUIRED_OVERFLOW. The development lab keeps its own measured, preview-only revisions. |
| V6 | Pin validated versions, settings and bindings in one atomic revision. Stage dependencies before swapping. Leave last valid same-format revision active on failure and never replay cached commands. | Simulate failed import, registry drift, interrupted publication, offline reload and reconnect. Verify the old revision survives failure and no stale writes occur. |
| V7 | Keep physical limits under [HAK-106](https://linear.app/haku-displays/issue/HAK-106). Reject unsupported scene, chart, history, motion and Full Page slot declarations in M1. Future support requires validation and both clients. | A literal chart currently gives UNSUPPORTED_FEATURE. V3 above tests field inference without adding a chart renderer. No placeholder blank output or silent downgrade. |

## Related references

- [Material and surface behaviour](materials.md)
- [Scene cost and kiosk measurement](scene-measurement.md)
- [Widgets in the production server](production.md)
- [Bounded history reports](history.md)
- [Charts](charts.md)
- [List inputs: one or many resources](list-inputs.md)
- [Presets: ready-made uses of a widget](presets.md)
- [Motion](motion.md)
- [Fitted lists and Up Next](fitted-lists.md)
- [Forecasts](forecasts.md)
- [Covers](covers.md)
- [Calendar views: ranges, month grids and day columns](calendar.md)
- [Climate and Media controls](controls-proof.md)
- [Package kinds and complications](complications.md)

- [SDK overview](../overview.md), [current getting started](../../../apps/docs/content/extend/make-an-extension.md), [presentation](../presentation.md), [extension packaging](../extension-packaging.md), [actions](../actions-and-permissions.md) and [developer tooling](../developer-tooling.md)
- [Component framework](../../architecture/component-framework.md) and [MCP authoring](../../architecture/mcp-authoring.md)
- Linear planning evidence · [Package](https://linear.app/haku-displays/document/12-sdk-widget-architecture-package-and-cutover-0262159aca60), [controls](https://linear.app/haku-displays/document/13-trusted-controls-and-binding-validation-d320fcc00281), [layout](https://linear.app/haku-displays/document/14-layout-adaptive-fitting-and-calendar-proofs-ab37ed83dff7) and [execution plan](https://linear.app/haku-displays/document/19-milestone-1-ui-foundations-implementation-plan-8430cf7e5fb7)
- [Milestone 1 visual parity inventory](parity.md)

### Visual parity composition

The reference Readout, Light, Climate and Media packages are ordinary JSON artifacts built through the public SDK. `stack({axis, align, justify, gap, fill}, ...children)` emits a row or column with explicit arrangement. Layout `padding` is in reference units. Named icon size, uppercase typography, font weight and numeric unit hierarchy are curated presentation choices. Sized values preserve complete line boxes in browser layout. Compact units follow the number baseline and can condense long readings.

Range `axis` controls the visual fill and the pointer coordinate. With `drag: 'relative'`, the value at pointer down plus the fraction of the target traversed determines the snapped value. Vertical movement upwards increases the value. Horizontal movement follows the writing direction. The whole control remains reachable for tap, drag and keyboard. `tapStyle` authors the switch face for a bound resource which only reports power. Its style receives boolean control state and cannot contain another action. `chip` places one button top-trailing over the range, outside its drag surface, and `travel` clears an outstanding target when the device stops; see [Corner chips](graphics.md#corner-chips).

`progress(value, total, {at, running})` draws a read-only bar for numeric bindings. For elapsed time in seconds, pass a timestamp string binding as `at` and an equality condition as `running`. The renderer adds elapsed seconds between that timestamp and the host's render time while the condition holds, and caps progress at the total. Without valid timing data, the track remains empty; without a valid timestamp, the bar shows the reported value. With `times: true` it shows elapsed and remaining time under the bar, and it ticks every second while running. With `seek: {action, arg, when?}` the bar becomes a slider that scrubs by drag, arrow, Page and Home/End keys; its action is checked like a range's, and it only scrubs while the timing is known and the action is granted (HAK-312).

Media additions (HAK-312, as v2's Media widget):

- `joined(separator, ...parts)` reads two to four string bindings as one text, skipping absent parts (for example "title — artist").
- `marquee(text)` loops a single-line text that overflows instead of ellipsizing it, as iOS does: it pauses 2 s with its start showing, scrolls at 30 units a second past its end with a 40-unit gap until the start is back, then pauses again. The trailing edge fades while it moves and the leading edge only while it is under way. Every marquee line on one tile pauses and starts together. On a display it runs only on the page being shown, and starts from its pause each time that page comes up (HAK-721). It stays still, with an ellipsis, under reduced motion and Low power.
- `image(source, fallback, label, 'square')` keeps a square artwork as wide as its column.
- `range(..., {track: 'groove', ends: {low, high}})` draws a thin groove with icons at its ends, as v2's volume.
- `range(..., {meter})`: while `meter` reads false the host draws no level and no ruler, and a lit tile lights whole; the control still drags, taps and
  shows its style. Bind it to a toggle setting, as Light's "Show level meter" (ADR-024, HAK-354).
- `outset: true` on a plain `button`, a `toggle` or `more({outset: true})` keeps its drawn glyph's own 24-unit box while its 44 px target reaches past it.
- `padding({horizontal, vertical})` insets across and down differently; `padding(n)` still insets every side.
- In a row, a square image is as tall as the row, reaching 2 units past it (v2's cover art).
- Play, pause and skip glyphs draw from v2's tighter transport crops.
- `artwork(layout, {image, when?, fill?})` tints the tile from the artwork's colour (`fill: 'tint'`, the default) or draws the artwork full bleed under a scrim (`fill: 'image'`). `scrim` takes conditions like `when`: while they fail the artwork shows as it is.

A layout's `padding` may also be `{vertical, start, end}`: v2's compact named control (2×1 Switch, Icon switch, Light, Fan, Slider, Button, Warmth and Climate) uses `{vertical: 6, start: 16, end: 12}`, so the name wraps to two lines above its state. Beside a glyph, a column of text now gives way instead of running past the tile, so its text wraps to its `lines`.

### Buttons

A `button` with a `shape` is one of Haku's default buttons (HAK-602). Haku lays out its icon and label and draws its states, so buttons match across widgets:

```ts
button(undefined, server.action('restart'), { label: 'Restart', shape: 'pill', icon: 'restart_alt' })
button(undefined, server.action('stop'), { label: 'Stop', shape: 'round', look: 'danger', icon: 'stop', filled: true, confirm: true })
```

| Option | Values |
| --- | --- |
| `shape` | `round` (a 44-unit circle), `pill` (30 units tall, as wide as its content) or `wide` (30 units tall, shares the row's free width) |
| `look` | `accent` (lit in the widget's key colour), `regular` (grey, the default), `quiet` (no background) or `danger` (red) |
| `size` | `small`, for list rows: a 30-unit circle, or 26 units tall. Every size keeps a 44 px target, so leave 44 px between the centres of neighbouring buttons |
| `icon`, `filled` | A Material Symbols name or an icon setting, drawn filled when `filled` is true |
| `show` | `icon`, `label` or `both`. A round button shows its icon and the others both, or the label when there is no icon |
| `color` | A palette colour for an `accent` button, instead of the key colour |
| `confirm` | `true` acts on a second tap |
| `busy`, `disabled` | Conditions, as `when` takes |

- **Second tap.** With `confirm`, the first tap lights the button and shows "Tap again to" and the label under it. The second sends the command. Four seconds without one, or a tap elsewhere, puts it back. Pass a string to word the note yourself. Use it for actions that interrupt something, such as stopping a server. It guards against a stray tap, not against someone who shouldn't have access.
- **Busy.** A turning glyph takes the icon's place while the command is on its way, and while the `busy` conditions hold, for work the device reports later. The button takes no taps meanwhile.
- **Disabled.** A button dims when its resource can't take the action, and while the `disabled` conditions hold, such as Next on the last page.
- **On a list's rows.** A button in a `fitList` row can read the row in its `args`: see [Buttons on a row](fitted-lists.md#buttons-on-a-row). For a list longer than its tile, see [Paged lists](fitted-lists.md#paged-lists).
- **Your own content.** `style` replaces the icon and label and keeps the shape, look and states. For a button that looks like nothing here, leave `shape` out, as Media's transport does.

### Photos

`photosSetting()` lets the Owner choose photos from a connection such as Immich (HAK-548). Studio shows the same choices as a Photos background: collections or single photos, order, how often they change and **Prefer photos that fit**, which compares photos with the tile's shape. Haku plays them, so a widget only draws the current photo:

```ts
const settings = { photos: photosSetting(), caption: toggleSetting('Date and place', false) }
const captioned = [{ field: setting(settings, 'caption'), equals: true }, { field: photo('place'), present: true }]
const tile = artwork(stack({ axis: 'vertical', justify: 'end', fill: true }, when(text(photo('place'), 'body'), ...captioned)),
  { image: photo('image'), fill: 'image', scrim: captioned, tap: 'next' })
```

- `photo(field)` reads `image`, `date` (the day it was taken, in the household's words), `place` and `album`. Each is missing when the source doesn't say, and all are missing with nothing chosen or nothing to show yet.
- Ask whether the Owner has chosen anything with `{ field: setting(settings, 'photos'), present: false }`. The setting has no other readable value.
- A package can have one photos setting (`PHOTOS_SETTING`). Without one, `photo(…)` fails with `SCOPE_INVALID`.
- Photos fade into each other. Low power and reduced motion cut. Text over a photo draws in the dark theme.
- `tap: 'next'` in the artwork options shows the next photo when someone taps the tile, and gives it its whole time (HAK-566). Controls over the photo keep their own taps, and with one photo the tile isn't tappable. It needs `image: photo('image')` and `fill: 'image'` (`ARTWORK_TAP`).
- The fit check draws a long date and place over a sample photo.

# Presentation specification

**Historical.** This specification describes widget format 2, which Haku no longer runs (HAK-329). See the [widget SDK contract](widgets/README.md) for the format widgets use now.

**Preferred direction.** A definition declares its configuration schema, data dependencies, supported presentations, actions, and compatibility. An instance selects its definition, configuration, and resource bindings. A presentation is a serializable tree with explicit structure. Data changes feed validated bindings, conditions, and bounded repeaters. Haku's renderer owns actual UI, accessibility, and theming.

SDK builders and [MCP authoring](../architecture/mcp-authoring.md) target the same presentation contract. Keep the document schema discoverable without requiring consumers to run builder code. Programmatic authoring needs structured validation errors for invalid nodes, bindings, and declared footprints.

## Built-in MVP widgets

[ADR-011](../decisions/ADR-011-mvp-frontend-display-authoring.md) adopts a small, versioned declarative format from the first built-in widgets. Studio preview and the display use the same renderer. The format describes Haku primitives and typed bindings independently of the frontend framework and component libraries.

[ADR-013](../decisions/ADR-013-mvp-widget-format-and-identity.md) selects composition from a small set of Haku primitives. A stack, text, a status indicator, and a power control are the starting set for the light example. The definition declares supported footprints, typed resource inputs, and an on/off action intent. The instance carries its resource binding and settings. The page owns placement. Live values and command progress change independently of the definition, and control grants remain server-side.

The renderer walks the versioned definition and renders supported primitives. Before publishing, Haku should check the footprint and verify that the binding supplies the required input and action types. A compatible light that is temporarily offline can render as unavailable. See the [MVP implementation handoff](../proposals/mvp-data-and-message-contracts.md#first-widget-definition) for the first definition shape. Validation limits and the wider SDK authoring contract still need design.

## Authoring and primitives

1. Standard templates let authors supply data and actions while Haku handles composition. Action, Value, Status, Text, Control Tile, Information Tile, List, and Metrics Grid are illustrative.
2. Declarative composition lets authors combine platform primitives and specify semantic alignment, emphasis, density, line limits, or overflow.
3. Isolated custom UI is a separate future proposal. The initial direction covers templates and declarative composition.

| Category | Candidate primitives |
| --- | --- |
| Layout and structure | VStack, HStack, Grid, Spacer, Divider, limited ZStack, Slot |
| Content and collections | Text, Icon, Value, Image, List, Repeat, PageGroup |
| Controls and visualization | Button, Toggle, Slider, Stepper, Segmented, Progress, Gauge, Chart |
| Logic and Full Page | Conditional, Switch, Format, SafeArea, ReadabilityRegion |

Layering should be constrained to supported compositions such as text over artwork. Required, preferred, and optional content priorities are proposed. Size-specific compositions, slot compatibility, optional Ambient and Interactive variants, and lifecycle state are defined in the [component framework](../architecture/component-framework.md).

## Bindings and expressions

Bind expressions to typed inputs declared by the component and resolved for its instance. Candidate operators include field lookup, typed comparisons, boolean operations, null/default handling, conditional selection, number and date formatting, and bounded collection transforms. The runtime interprets an expression tree without evaluating JavaScript. More complex transformations belong upstream in the integration layer.

## Validation and compatibility

The preferred flow validates schema version, allowed node types and properties, binding and action references, footprint and slot compatibility, media references, and execution limits. Document size, depth, repeat counts, expression complexity, and chart data need explicit bounds. The numeric limits, null and error semantics, version and migration policy, author diagnostics, and selection rules are open. [ADR-023](../decisions/ADR-023-display-clock-nodes.md) adds `time` and `date` nodes that read the display's clock, and title and body text variants.

## Package format version 2

[ADR-031](../decisions/ADR-031-widget-sdk-and-style-system.md) defines version 2. The schema and validator are `v2WidgetPackageSchema` and `v2WidgetPackageSchemaFor(capabilities)` in [`@haku/contracts`](../../packages/contracts/src/v2-widgets.ts). Version 2 is the only widget format. Server import, extension releases, Studio and the Display Runtime use it, and version 1 was removed in HAK-118. Migration 0035 moves the built-in widgets and the displays that publish them to version 2. A database that holds imported or extension version 1 packages must be reset.

A version 2 package has these parts:

| Field | Holds |
| --- | --- |
| `inputs` | Each input names a capability, such as `{ "capability": "light.power.v1" }`. Standard capabilities come with Haku. An extension supplies its own to `v2WidgetPackageSchemaFor`. `multiple: { "max": 8, "mode": "combine" }` lets the Owner bind up to `max` resources to one input, in order; the server combines their reports into one, so layouts read it like a single resource's. Only capabilities with a combine rule allow it (today `calendar.events.v1`), and controls can't target such an input |
| `settings` | Declared settings (kind, label, default), read with `{ "bind": "setting.<name>" }`. See [Declared settings](#declared-settings) |
| `palette` | Author colours, each with a `light` and a `dark` hex value |
| `container` | `shape` (`standard`, or `capsule` on one-row or one-column footprints) and `background` (system, palette colour, a colour from an expression over the inputs, gradient or image). An expression colour is #rrggbb, such as a weather condition passed through `match`, or an image URL whose average colour is taken (album artwork, darkened and quietened so the cover stays brightest); `fallback: { "palette": "<name>" }` paints the tile while there is no usable colour, so a widget that is always tinted never shows the system surface. A colour or gradient is clamped to mid brightness (OKLCH lightness 0.40 to 0.56, chroma up to 0.13, then darkened until white passes 4.5:1), keeps the same look in every appearance, Glass, Tinted and Low power, gets the satin finish on top and always takes white text (ADR-032). A colour or image background may take a `when` expression; while it is false the tile shows the system surface (Media with nothing playing) |
| `assets` | Bundled monochrome SVG icons, plus image paths under `assets/` |
| `layouts` | One entry per footprint (`"2x2"`, `"1x1"`, or `"full"` for Full Page), each with a `root` tree and optional `ambient` and `interactive` variants. A layout may set its own `background`, with the same kinds as `container`, in place of the container's for that footprint (Media 4×4 sets the artwork full-bleed). Full Page layouts declare named `slots` |
| `drawer` | Optional. Rows the More drawer shows, shared by every layout. See [More drawer](#more-drawer) |

Nodes come from five families:
- **Layout:** `stack`, `grid`, `overlay`, `well`, `spacer`
- **Content:** `text`, `value`, `icon`, `image`, `time`, `date`

An `icon` (on an icon node, a chip toggle or a button) is `{ "name": … }`, a Material Symbols Rounded name such as `lightbulb`, `{ "asset": … }`, or `{ "setting": … }`: the icon a string setting names, so the Owner can pick it in Studio. The setting must be declared with kind `icon` ([ADR-033](../decisions/ADR-033-generic-controls-and-basic-widgets.md), [ADR-035](../decisions/ADR-035-declared-settings.md)).

The renderer draws Material Symbols Rounded ([ADR-037](../decisions/ADR-037-split-icon-system.md)). Outline is the default. An icon node can set `fill` for a state the glyph shows, such as `{ "bind": "lock.isLocked" }`. Lit switch, slider and chip icons use Fill. A line-only Material glyph keeps its outline in both switch states. Media transport is always filled. Bundled icons draw as supplied.

An icon can set a `label` expression for its accessible name. A read-only widget can bind `container.lit` to a reported state to use the same lit surface and filled glyphs as a switch. A stale lit state uses an outline until a fresh reading arrives. `container.litTint` takes a colour temperature in kelvin and draws the lit surface in that warmth; null keeps the key colour ([ADR-032 amendment](../decisions/ADR-032-surface-controls-and-widget-finish.md#amendment-7-december-2026-warmth)). `container.attention` turns the tile amber while it is true, for a state worth noticing such as a garage door left open; stale data never shows it. An icon with `spin` turns slowly while the expression is true, such as a fan that is on, and holds still in low power and under reduced motion ([ADR-033 amendment](../decisions/ADR-033-generic-controls-and-basic-widgets.md#amendment--fans)). An icon with `chip: true` sits in a 40 px round chip, lit with the tile and amber with the attention tone ([ADR-032 amendment](../decisions/ADR-032-surface-controls-and-widget-finish.md#amendment-6-december-2026-covers-and-the-attention-tone)).
- **Data:** `repeat`, `gridRepeat`
- **Drawing:** `shape`, `ring`, `bar`, `sparkline`, `chart`
- **Controls:** `toggle`, `button`, `slider`, `stepper`, `segmented`, `more`

Surface controls ([ADR-032](../decisions/ADR-032-surface-controls-and-widget-finish.md)): a control at a layout root owns the whole tile. It takes `content` (up to 8 nodes, no controls inside) drawn on the surface. A toggle lights the surface, or with `presentation: "chip"` only its icon chip. A slider takes an `axis` and an optional `tap` that toggles power, and a stepper takes an `axis` and a `unit`. A control layout on one row or one column is a capsule; every other layout is a rounded rectangle. `v2LayoutShape(manifest, footprint)` decides, and a layout may set `shape` to override it where the footprint allows. Controls inside a larger tile, such as Media transport, are flat target regions sized by the 1u guideline; a button with `presentation: "pill"` is instead a filled capsule with its label, or a round filled button when it has no label. A control with `content` may also be a region of the tile: a child of the root horizontal stack, or of a horizontal stack that is a direct child of a vertical root (rows of regions). It owns its part of the tile to the edges and is split from its sibling by a centred hairline (the Climate target); a vertical stepper region steps up in its upper half and down in its lower half. Any other depth is rejected with "Only children of the root horizontal stack, or of a horizontal stack directly inside a vertical root, can be regions." A toggle nested in a tile with `presentation: "chip"` and an `icon` draws as a round power chip. A stepper's `limits` (`min`, `max`, `step` expressions) narrow its bounds at runtime to what the device reports. A slider's `limits` (`min`, `max`) do the same, and `gradient: "warmth"` draws its groove, or its surface, as the warmth ramp. A vertical surface slider at the root may take `presentation: "slats"` (a blind: slats hang from the top to the closed amount, and a tap sets the position) and `stop: { action, when }` (a lit Stop chip in the top trailing corner while `when` holds; the action takes no arguments). A button may take `actionCases: { value, cases }` to send the case's action for the value, else `action` (a garage door opens, closes or stops). `accent` on a round or pill button lights it. A `ring` with `indeterminate` true draws a turning arc in place of a value ([ADR-032 amendment](../decisions/ADR-032-surface-controls-and-widget-finish.md#amendment-6-december-2026-covers-and-the-attention-tone)).

`haku-sdk` ships templates over these primitives as `templates.Switch`, `IconSwitch`, `Button`, `Slider`, `Stepper`, `SegmentedControl`, `Mode`, `Readout`, `Media` (with `mediaContainer`, `mediaPalette` and `mediaPlayPause`, for the always-tinted Media), `Climate`, and the weather templates `WeatherNow`, `HourlyForecast`, `DailyForecast` and `Forecast` (with `weatherContainer`, `weatherPalette`, `weatherColors`, `weatherWords` and `weatherIcon`: tinted by the condition, captioned with the forecast's `location`, or `name` when the forecast doesn't give one, laid out as the [weather widgets amendment](../decisions/ADR-033-generic-controls-and-basic-widgets.md#amendment--weather-widgets) describes). Each returns layouts by footprint, matching the Haku DS "Widget language v2" boards, to spread into `defineWidget({ layouts })`; `templates.only(layouts, '2x1')` keeps the footprints you want. `haku-widget preview` measures every target and warns, without rejecting, when one falls under the 44 px floor, runs outside its tile or packs more than about three into 2u. Stack gaps take half steps of 4 px, from 0 to 8 units.

**Widget names.** Pass `nameLines: 2` to `templates.Switch`, `IconSwitch`, `Button`, or `Slider` for the named 2×1 and 2×2 layouts. `templates.Stepper` and `Readout` use the option on 2×2; `WeatherNow` always gives the place two lines on 2×2. `templates.Climate` uses it on 2×1 and 2×2, which is also the 4×2's left half. The default remains one line. For custom surface controls, `contentLayout: "named"` opts `content` into this spacing. On 2×1, use a horizontal stack with the icon and a vertical stack containing a two-line `Title` and an optional one-line `Label`. The renderer keeps the state or reading visible if the calibrated tile needs a one-line name. A vertical 2×2 stepper with named content keeps the plus glyph clear of its title. Text styling and control targets use the existing display tokens.

At 4×2, Media centers the transport between the track details and the progress bar, at the same target spacing as 4×6 and 6×3. Play/Pause is centered over the progress bar. At 4×4, 6×3 and 4×6 one row carries power, the transport and a more glyph, power and more in `secondary`; more has no action yet. Supported Previous and Next buttons stay visible and disabled while the player is idle.

Images bound to a `media.playback.v1` input's `artwork` retain their space and show a music note while missing, loading, or failed. A full-bleed Media background uses the system surface until artwork loads.

Values, names and supporting text sit directly on the surface. A `well` is the only inset screen: use it for dense data such as an hourly forecast, a dot matrix or a list. Its children count toward the render budget like a stack's. A horizontal `repeat` as a well's child runs edge to edge in equal columns with captions at Geist Mono 10, as the Home board's hourly forecast does.

The renderer draws corners; a presentation never sets a radius. Tiles follow the display's Corners setting, and an `image`, a `well` and inline buttons are concentric with the tile or well they sit in: their radius is the container's minus its inset, with a small minimum ([ADR-032, concentric corners](../decisions/ADR-032-surface-controls-and-widget-finish.md#amendment-6-december-2026-concentric-corners)). Album art therefore follows the tile at every size and corner setting with no extra settings.

Any node can carry:
- `when`, to make it conditional
- `accent`, to take the tint
- `priority`
- `transition`: `crossfade`, `blurSwap`, `slide` or `numberRoll`

Text takes a type role (`display`, `title`, `body`, `label` or `caption`) and never a pixel size or font. Colours are semantic tokens, `{ "palette": name }`, or a ramp step `{ "ramp": "accent", "step": <expression>, "steps": 5 }`.

Set `overflow: "marquee"` on a text node to scroll a single line when it overflows. The line pauses briefly at each end and repeats. Low power and reduced motion use static ellipsis. For a combined label, `join(" — ", title, artist)` in the SDK combines scalar values and skips missing or empty parts.

Layout options, all in grid units so they scale with the display (no pixel sizes):
- `grow: true` on any child of a stack takes the stack's spare room along its axis, such as a label that pushes a button to the far edge.
- `case: "original"` on a text node keeps its letter case where the role would otherwise upper-case it (captions).
- `size: "small"` on an icon draws it at 3.5 units instead of the standard size, for icons beside a control such as volume.
- `size: "medium"` draws an icon at three quarters of the standard size, for glyphs in lists such as the weather widgets' hours and days.
- `tabular: true` on a text node gives it tabular digits (every digit the same width), so numbers line up down a list. Value nodes are tabular by default.
- `aspect: "square"` on an image draws the largest square its stack has room for, centred, as a cover.
- A stack may set `inset` (0.5 to 8 units) to sit in from the sides while its siblings keep the full width.
- A layout may set `padding` (1 to 8 units in half steps; 3.5 by default) for its tile inset.
- An image background may set `scrim: "low"` to darken only the foot of the artwork, under the text, or `scrim: "edges"` to darken the head as well, for a header over the artwork.

A button may set `color` to draw its glyph in a colour token, such as `secondary` for a lesser control beside the main ones (Media's power). A button may use a `disabled` expression to stay visible and prevent activation while the expression is true. Use `when` to control whether the button is drawn.

A glyph-only button inside a tile (no `presentation`) is a target two thirds of a cell wide (three in 2u), never under 44 px. At either end of a horizontal stack it reaches into the inset, so its glyph lines up with the content edge, the same edge as a progress bar or title. In height it takes only its glyph's room: the 44 px target reaches past its row, so rows sit as close as their glyphs and a top row's glyph lines up with the tile's inset. Space rows that hold targets at least 44 px apart, centre to centre, so their targets don't overlap.

A `progress` node can set `showTimes: true` to display elapsed and remaining time using the same clock as the bar. When its `placeholder` expression is true, it displays an empty track and `--:--` for any time labels. A `progress` bar draws in the `bar` style described below.

A `progress` can also seek. Give it `input` (the media input), `seek` (the action, normally `seek`) and `seekable` (an expression, normally `{ "bind": "<input>.supports.seek" }`; true by default). When the player supports seeking and the action is available, the bar becomes a slider: a drag shows the time under the finger in the elapsed label and sends one `seek` with `{ position }` in seconds on release, and the bar holds that position until the player reports it. Arrow keys skip 5 s, Page Up and Page Down 30 s, Home and End go to the ends. Without seek support, an available action or a loaded track, it stays a read-only progress bar. `mediaProgress(input, showTimes, { seek: true })` in the SDK fills these in. Surface progress can't seek.

A nested `slider` (one inside a tile, not at the layout root) is an inline range ([ADR-038](../decisions/ADR-038-inline-sliders-groove-and-bar.md)). Its `presentation` picks the look:

- `groove`: for values you set, such as Media volume. A 14 px recessed groove with a secondary fill up to the level and a 2 px edge line. While dragging, it grows by 4 px and shows the value beside the edge.
- A `bar` node fills from 0 to `value` (0–100). With `from` it draws only the span from `from` to `value`, on a scale from `min` to `max` (expressions, 0 and 100 by default), as Forecast draws each day's low to high across the week; it draws empty when any end is unknown.
- `bar`: for values you mostly read. A 4 px bar with no knob that grows to 10 px while dragging.
- `track`: the older name for `groove`. It still validates, but new packages should use `groove`.

Both draw in the content colour, never the key colour, and keep a 44 px hit area across the track. A horizontal slider takes 16 px of height, the size of its glyphs, and its hit area reaches past the row like a glyph button's target. A tap sets the value at that point and a drag follows the finger; the value is sent on release, or every half second while dragging a light. Arrow keys step, Page Up and Page Down step by ten, and Home and End go to the ends. An inline slider can take `icons: { low, high }`, glyphs drawn at the start and end of its track. They sit outside its hit area, so a drag maps over the track alone. Surface sliders draw their content instead and take no icons.

An inline slider or a `progress` can set `axis: "vertical"`. It then fills from the bottom, takes the height its column gives it (never less than two cells), and its 44 px hit area extends into the tile's padding so the lane sits 20 px from the tile edge. While a vertical groove is dragged, its value shows in place of the `high` glyph. A vertical `progress` with `showTimes` puts the remaining time above the bar and the elapsed time below it.

An inline slider with a `presentation` stays in place, disabled, in a preview, on a read-only display, or while its value is unknown. One without a `presentation` is hidden when its action isn't available.

Expressions are a literal, `{ "bind": "<input>.<field>" }`, or an operation: `compare`, `and`, `or`, `not`, `default`, `format` (number, percent, date, time, `hour`, duration, relative, minutes, `elapsed` (how long ago, short: "12 min"), `capitalize`, which upper-cases the first letter of a string, `day`, a time's day as an agenda heads it: Today, Tomorrow, else "Wed 9 Dec", and `weekday`, the short weekday alone ("Thu"), and `dayOffset`, the number of days from today to that day on the display's clock, which compares, and `hourOfDay`, the hour on the display's clock: "8 AM" on a 12-hour clock, "08:00" on a 24-hour one), `min` and `max` (`{ op: "min", list, field?, where?, limit? }`: the smallest or largest number in a list, or in one field of its items, such as a week's lowest low; `where` (with `item` and `index` in scope) and `limit` keep part of the list first, as a repeat does, so a bar's scale can span just the days a list shows; null when there is none), `includes` (`{ op: "includes", list, value }`: true when the list holds the value, false when `list` is missing or not a list; a list setting reads as a list), `scale`, `clamp` or `match` (the case whose key equals the value, else `otherwise`: a condition to its colour or its words). `round: "down"` on a `minutes` format counts whole minutes left, as transit boards do (3:49 reads 3, under a minute reads 0); by default `minutes` rounds up. `pad: 2` on a `number`, `minutes` or `hourOfDay` format pads a one-digit result to the width of two digits, so "8 AM" takes the width of "10 AM"; a text node draws a leading pad as a hidden digit. Inside a repeat, `item` and `index` refer to the current element. `{ "bind": "status" }` is the widget's status while it has one (Sending, Rejected, Stale, No data, Setup), else null: bind a state line to it, as the templates do, and the status shows there instead of as a tag over the tile. `status` is reserved and can't name an input.

`format.number(value, { digits })` accepts a constant or a numeric expression that resolves to an integer from 0 to 6. An omitted or unusable precision displays up to one decimal place.

### Declared settings

[ADR-035](../decisions/ADR-035-declared-settings.md) replaced `settingDefaults` with `settings`: up to 32 declarations, each with a `kind`, a `label` (up to 64 characters) and a `default`. Studio draws its control from the declaration, and the server rejects a saved value that does not fit it (`INVALID_WIDGET_SETTING`). In `defineWidget({ settings })` use the helpers from `haku-sdk`:

| Helper | Kind | Options | Value |
| --- | --- | --- | --- |
| `text(label, default, options)` | `text` | `maxLength` (up to 512), `multiline`, `nullable` | string |
| `number(label, default, options)` | `number` | `min`, `max`, `step`, `nullable` | number |
| `toggle(label, default)` | `toggle` | none | boolean |
| `choice(label, choices, default, options)` | `choice` | `nullable` | one choice's value |
| `icon(label, default)` | `icon` | none | a Material Symbols name |
| `hourCycle(label, default)` | `hourCycle` | none | `h23` or `h12` |
| `list(label, choices, options)` | `list` | `max` (1 to 16), `min`, `offeredBy`; `default` is required | an ordered list of distinct strings |
| `optionIcons(label, fromInput(input, field))` | `optionIcons` | none; `default` is `{}` | a map of up to 16 options to Material Symbols names |

Choices are fixed, `[{ value, label, icon? }]` with 1 to 24 entries, or `fromInput(input, field)`, the strings a declared input's array-of-strings field reports. A choice from an input is its own label and has no icon. The server checks fixed values against the choices, and checks values from an input for shape only, because the device's list can change.

A list holds distinct values in the Owner's order, up to `max`, and is saved in publications and display settings as an array of at most 16 strings. Its `default` is required: a list of values, or, for a list from an input, `null`. A list from an input may default to `null`, which means follow the device: Studio shows the device's options ticked in their order, and the first edit saves an explicit list. `null` does not make a layout read the field. To follow the device in a layout, write `default(setting.x, input.field)`. A fixed list may set `offeredBy: { input, field }` so Studio marks choices the unit does not report as "Not offered by this unit".

An `optionIcons` setting holds the icon the Owner picks for each option an input reports ([HAK-151](https://linear.app/haku-displays/issue/HAK-151)). It is for options the package can't know in advance, such as the free-text options of a Home Assistant `select`: fixed choices carry their own icons. It is saved as a map of up to 16 options (1 to 64 characters) to Haku icon names. A layout reads it only through a segmented control's `iconSetting`; binding `setting.<name>` to it is rejected. Studio draws one icon picker per option the bound device reports, shows the icon the device reports for an option (or else the layout's own) as its default, and drops picks for options the device no longer reports when it next saves.

Layouts render a list through the display additions below: a `repeat` over the list setting, with `item.label` and `{ "item": "icon" }` for a fixed choice, and `where` to filter.

Validation reports each problem with the path of the node at fault and the limit it breaks. It rejects:
- undeclared inputs, fields, settings, palette entries, icons, images and slots
- bind paths that the capability's report schema doesn't contain, including fields of repeated items
- repeats, grid repeats, sparklines and charts over anything but a list
- actions that the capability doesn't declare, and control arguments that don't match the action's argument schema
- palette text colours below 4.5:1 contrast against the Solid surface in either appearance (3:1 for display and title text and for values)
- unsafe SVG
- layouts over the provisional render budgets in `v2WidgetBudgets`

The render budgets are 32 to 256 nodes depending on footprint area, 12 levels of nesting, 400 items per repeat, 1,600 rendered nodes including repeats, and 32 operations per expression. [HAK-106](https://linear.app/haku-displays/issue/HAK-106) sets the final numbers.

### Display additions (3 December 2026)

These nodes and options come with [ADR-035](../decisions/ADR-035-declared-settings.md) so that a layout can draw a declared list setting and a list-valued report field, as Climate does for modes, fan modes and swing.

**Series colours.** A colour may be `{ "series": <expression> }`: one of six theme accents (`--hd2-series-0` to `-5`), picked by the number the expression gives and wrapping past 5, so the entries of a list keep their own colour, such as the calendars of a calendar set. They pass 3:1 on the finish in both appearances and are for dots, bars and glyphs, not body text. Tinted rendering draws every series in the accent.

**Repeats.** `repeat` and `gridRepeat` take `items` as an expression, not only a bind: a bind to a list, or `default(...)` whose branches are all lists of the same kind of item. `default(setting.modes, climate.modes)` follows the Owner's list when there is one, else the device's. An optional `where` expression keeps the items it holds for, evaluated with `item` and `index` in scope, before `limit` applies. `index` counts the kept items. In `haku-sdk`, `Repeat` and `GridRepeat` accept a bind path or an expression for `items`. A `repeat` may set `groupBy: { value, heading }`: before each run of kept items whose `value` differs from the item before, it draws `heading` in the scope of the run's first item, as the Calendar agenda heads each day. Headings count toward the rendered-node budget like the template. A `repeat` may set `justify` (`start`, `center`, `end`, `between`) to place its items along its axis: a horizontal repeat whose columns don't grow uses `between` to run flush with the content edges, with even space between the columns.

**Item label and icon.** When a repeat walks a list setting, `{ "bind": "item.label" }` is the repeated value's label: the label of its fixed choice, else the value itself. A repeat over a list setting of fixed choices may also draw `{ "item": "icon" }`, the icon its choice declares. The icon form is rejected anywhere else, and over a list that comes from an input, where a choice is its own label and has no icon. `{ "item": "icon", "setting": "modeIcons" }` looks the item up in an `optionIcons` setting first and falls back to the choice's icon, so a chip can share its icon with a segmented control or drawer row that uses the same setting as its `iconSetting`.

**Stepper options.** A `stepper` steps through either a range (`min`, `max` and `step`) or `options: { "bind": "<input>.<field>" }`, a list of text, never both. A list stepper moves one option per tap, up to the next and down to the previous, with no wrap and no hold to repeat. The chosen option shows at once, capitalised, or by its own name from `labels` (a map of up to 16 options to names of up to 16 characters, such as `{ "medium": "Mid" }`; only a list stepper takes it), and the action goes out once the taps stop, with the option as its one argument, so the action's argument must be text. A value that is not among the options sits before the first: up goes to the first option and down is disabled. A list stepper takes no `limits` or `unit`.

**Segmented.** A `segmented` control sends one option from a list: `options` is an expression like a repeat's `items`, `where` filters it with `item` in scope, and `limit` (1 to 10, `Segmented` defaults to 5) caps it after the filter. The current `value` is lit and a tap sends the option as the action's one text argument. Labels come from the bound input's report (`control.mode.v1`'s `labels`, keyed by option; [ADR-036](../decisions/ADR-036-device-parts-and-option-icons.md)), then `labels`, then a list setting's fixed choice, then the option capitalised (or as given with `case: "original"`). `show` (`label`, `icon`, `both`) adds glyphs: an option's icon is the Owner's pick from `iconSetting`, then the report's `icons`, then the node's `icons`, then a fixed choice's icon. `iconSetting` names an `optionIcons` setting and satisfies `show: "icon"`. If the action's argument is an enum, every value a source of the options is known to offer (a report enum, a list setting's fixed choices, each branch of a `default`) must be in it; free-text sources pass. In `haku-sdk`, `Segmented(input, action, value, items, options)` builds it. The optional `arrangement` defaults to `row`. `stack` puts one option in each row. `balanced` uses one row for up to three options, then splits the options evenly across two rows, giving the first row the extra option when the count is odd. Each row fills its width, and all options are in one radio group. `templates.SegmentedControl` supplies 4×2 (10), 4×1 (5), 2×2 (2 stacked), 2×1 (2 side by side), and 1×1 (1). `templates.Mode` still supplies the 4×1 row.

A segmented node can set `showSetting` to the name of a fixed, non-nullable `choice` setting whose values are drawn from `label`, `icon`, and `both`. The setting overrides `show`. If no valid setting value is available, the node uses `show`, which defaults to `label`. A declaration that offers `icon` or `both` needs the same icon source as static `show`. An icon-only segment keeps its label as the accessible name and displays the label if the option has no icon.

`targetRowsFit(width, height, rows)` in `haku-sdk` checks equal-height rows of full-width targets using each row's target count. Pass dimensions in CSS pixels at the display's actual zoom. The SDK preview measures rendered targets, including segments, and applies the same 44 CSS px floor. Fit warnings are guidance and do not affect placement or publishing. See the 4 December amendment to [ADR-032](../decisions/ADR-032-surface-controls-and-widget-finish.md).

**Split look.** A stepper takes `presentation: "split"`, an optional `caption` expression and `controls: "leading" | "trailing"` (default `trailing`). The caption sits over the value, both aligned to the edge away from the controls, the divider runs only under the controls with a short stub at the far edge, and the two controls (+ above −, or the chevrons for a list stepper) sit at one edge. A split stepper is always vertical, and counts as a region without any `content` (it draws its own caption). `caption` and `controls` are rejected without `presentation: "split"`.

**Mode chips and value weight.** A `button` takes `presentation: "chip"`: a bare glyph in a 40 px round target whose `label` only names it for screen readers (it is not drawn) and which sits on the selected disc when `accent` is true, with `aria-pressed` set to match. Climate draws one of two buttons per mode, picked by `when`. A `value` takes an optional `weight` (`regular`, `medium`, `bold`), as `text` does. A `shape` of `rule` is a hairline across its stack (1 px wide and chip-high in a row, 1 px tall in a column), always in the hairline colour; its `fill` is required but ignored. Only a list stepper region whose action the unit does not take is not drawn: it leaves its quadrant empty, while a range stepper or any other region stays a read-only readout.

**Nested regions.** See Surface controls above and the amendment to [ADR-032](../decisions/ADR-032-surface-controls-and-widget-finish.md).

**Icons.** The climate controls use `keyboard_arrow_up`, `keyboard_arrow_down`, `thermostat_auto` and `swap_vert`. The shared renderer supplies their artwork.

### More drawer

[ADR-039](../decisions/ADR-039-more-drawer-system-drawn-rows.md) adds a drawer for settings that don't fit on the tile. The package lists the rows as data; the Display Runtime draws every drawer the same way ([Display Runtime](../design/display-runtime.md#more-drawer)).

```json
"drawer": {
  "title": { "bind": "setting.label" },
  "sections": [
    { "label": "Mode", "rows": [{ "kind": "choice", "label": "Mode", "input": "climate", "action": "setMode",
      "value": { "bind": "climate.mode" }, "options": { "bind": "climate.modes" },
      "where": { "op": "compare", "cmp": "ne", "args": [{ "bind": "item" }, "off"] } }] },
    { "label": "Swing", "rows": [{ "kind": "pair", "rows": [
      { "kind": "choice", "label": "Up/down", "input": "climate", "action": "setSwing", "value": { "bind": "climate.swing" }, "options": { "bind": "climate.swingModes" } },
      { "kind": "choice", "label": "Left/right", "input": "climate", "action": "setSwingHorizontal", "value": { "bind": "climate.swingHorizontal" }, "options": { "bind": "climate.swingHorizontalModes" } }] }] }
  ]
}
```

| Row | Holds | Draws as |
| --- | --- | --- |
| `choice` | `label`, `input`, `action`, `value`, `options`, and optional `where`, `labels`, `icons`, `iconSetting`, under the `segmented` rules | A segmented track (icon over label) for up to 5 options; a select row that opens a list page for 6 or more |
| `pair` | Two `choice` rows | Two select rows side by side; one half alone draws full width |
| `stepper` | `label`, `input`, `action`, `value`, `min`, `max`, optional `step` (1), `unit`, `limits` | Label, value and − / + keycaps |
| `toggle` | `label`, `input`, `action`, `value`, optional `icon` (`power`) | Label and a 104×44 switch: a recessed track with a raised thumb carrying the icon, sliding to the end and tinting the track when on |
| `level` | `label`, `input`, `action`, `value`, `min`, `max`, optional `step`, `unit`, `limits`, `gradient` | Label, value and a full-width groove set where it is touched ([ADR-039 amendment](../decisions/ADR-039-more-drawer-system-drawn-rows.md#amendment-7-december-2026-level-and-toggles-rows)) |
| `toggles` | `label`, `input`, `action`, `items`, `itemLabel`, `value`, optional `args`, with `item` in scope | A toggle row per item, up to 8, else 7 and "Show all N" opening a list page; the action's one unset boolean argument is the switch |

- **Limits:** at most 4 sections and 8 rows (a `pair` counts as 2). Section and row labels are at most 24 characters.
- **Visibility:** every section and row may take `when`. A row also hides when the unit doesn't take its action or a choice has no options; a section with no rows left hides.
- **Title:** `title`, else the widget's `label` setting as the tile shows it.
- **Sending:** each change is sent at once, as on the tile. Pending values and failure marks are kept per input and action.
- **Every setting:** list every setting the widget has, the ones on the tile too, so a small layout without them can still reach them.
- **Icons:** a choice's icons resolve as a segmented control's: the Owner's pick in `iconSetting`, then the device's, then `icons`. Point a segmented control and a drawer row over the same options at one `optionIcons` setting so the Owner picks each icon once.

A layout opens the drawer with `{ "type": "more" }`, a glyph button named "More settings for" the title. Validation rejects a `more` node without a `drawer` ("Declare a drawer for the More button to open."), a second one in a layout ("A layout has at most one More button.") and one inside a control's `content`. Long-press (500 ms, held still) opens the drawer from any layout of a widget that has one, except on a stepper's − and +, which keep hold-to-repeat. With no visible rows the button hides and long-press does nothing.

`haku-sdk` builds these with `More()`, `Section(label, rows, { when })`, `Choice(label, input, action, value, options, { where, labels, icons, iconSetting, when })`, `Pair(first, second)`, `DrawerStepper(label, input, action, value, { min, max, step }, { unit, limits })` `DrawerToggle(label, input, action, value, { icon })`, `DrawerLevel(label, input, action, value, { min, max, step }, { unit, limits, gradient })` and `DrawerToggles(label, input, action, items, { itemLabel, value, args })`, passed to `defineWidget` as `drawer: { sections: [...] }`. `groupOf(input, label)` returns a group's members section, whether it is partly on (`mixed`) and its count ("2 of 4 on") for a control that reports `members`.

### Visual change for packages published before ADR-032

Packages published before ADR-032 render with the new finish without republishing. Their `value` nodes no longer draw a well: the value sits on the surface in Geist Light at 40, 32 or 24 px. Type follows the ramp (Geist Mono 11 for captions, Geist 13 for supporting text, names at 14 or 16 Medium) and tiles use a 14 px inset, 16 px in capsules. A package that relied on the old value well for contrast over a custom background should wrap the value in a `well` node.

See the [runtime proposal](../proposals/presentation-runtime.md) for a concrete illustrative tree.

### Capability schemas

A capability declares the report a resource sends and the actions it accepts, in a bounded subset of JSON Schema ([`v2-capabilities.ts`](../../packages/contracts/src/v2-capabilities.ts)). Standard capabilities (`light.power.v1`, `sensor.number.v1`, `sensor.state.v1`, `light.control.v1`, `light.warmth.v1`, `fan.control.v1`, `media.playback.v1`, `calendar.events.v1`, `climate.control.v1`, `weather.forecast.v1`, `cover.position.v1`, and the generic controls `control.power.v1`, `control.level.v1`, `control.number.v1`, `control.press.v1` and `control.mode.v1` from [ADR-033](../decisions/ADR-033-generic-controls-and-basic-widgets.md)) are written in the same language. Extensions declare their own in capability files ([HAK-114](https://linear.app/haku-displays/issue/HAK-114)).

Read-only sensor reports use `sensor.number.v1` for a numeric `value` with optional `unit`, `digits` (0–6) and `deviceClass`. Use `sensor.state.v1` for a raw `state` up to 255 characters, a display `label` up to 64 characters, `active` (boolean or null), and optional `deviceClass` up to 32 characters. Use null for `active` where the state has no binary meaning.

`cover.position.v1` reports a cover's `state` (`open`, `closed`, `opening`, `closing`), its `position` 0 to 100 or null, `since` (when the state last changed, ISO 8601, or null), an optional `deviceClass`, and `supports` (`open`, `close`, `stop`, `position`). It takes `open`, `close` and `stop` with no arguments and `setPosition` with an integer `position` ([ADR-033 amendment](../decisions/ADR-033-generic-controls-and-basic-widgets.md#amendment--covers)).

```json
{
  "name": "github.contributions.v1",
  "report": {
    "type": "object", "required": ["total", "days"],
    "properties": {
      "total": { "type": "integer", "minimum": 0 },
      "days": { "type": "array", "maxItems": 371, "items": {
        "type": "object", "required": ["date", "count"],
        "properties": { "date": { "type": "string", "maxLength": 10 }, "count": { "type": "integer", "minimum": 0 } }
      } }
    }
  },
  "actions": { "refresh": { "args": { "type": "object", "properties": {} } } }
}
```

| Type | Keywords |
| --- | --- |
| `object` | `properties` (at most 32), `required`, `nullable` |
| `array` | `items`, `maxItems` (required, at most 400), `nullable` |
| `map` | `values`, `maxEntries` (required, at most 400), `nullable` |
| `string` | `maxLength` (required, at most 4,096), `enum` (at most 32 values), `format: "picture"`, `nullable` |
| `number`, `integer` | `minimum`, `maximum`, `nullable` |
| `boolean` | `nullable` |

A `map` holds values of one schema under keys the report chooses, such as an icon per option: keys are text of 1 to 64 characters without control characters. Objects, arrays and maps nest at most 6 levels, and a schema declares at most 256 fields in all. No other keyword is accepted. The largest report a schema allows must fit in 64 KB, so every report that passes validation fits. A `string` with `format: "picture"` names a picture, which only an image, an artwork surface or a shader's `image` colours can draw ([Pictures](runtime-modules.md#pictures)). Action names are camelCase, an action takes at most 8 arguments, and arguments are scalars.

Controls are checked against the action. A button's literal arguments must match their types, and it must pass every required argument. A toggle, slider or stepper sends one value, so the action needs one required argument of that type: a boolean for a toggle, a number for a slider or stepper. A slider's or stepper's range must sit inside the argument's bounds, and an integer argument needs whole-number `min` and `step`.

The same definition gives the server's report and argument validator (`v2ReportValidator`, `v2ValueValidator`) and the largest report used to size publications (`v2WorstCaseValue`).

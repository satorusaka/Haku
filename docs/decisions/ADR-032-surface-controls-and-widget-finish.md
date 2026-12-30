# ADR-032 · Surface controls and widget finish

**Status** · Accepted by the project owner on 1 December 2026. Amends [ADR-031](ADR-031-widget-sdk-and-style-system.md) (style system and primitives) and the Display runtime section of the [design direction](../design/direction.md). Design reference: Haku DS, page "Widget language v2". Sliders and progress inside a tile, and the height glyph buttons take, are amended by [ADR-038](ADR-038-inline-sliders-groove-and-bar.md). For widget format 3, appearances become compositions and controls use registered action policy by [ADR-042](ADR-042-widget-sdk-v3.md).

## Context

The display language makes the readout well the default home for a value. The version 2 renderer draws every `value` node as a near-black well in both appearances, and about half the tiles in the Haku DS Home sample sit in one. Tiles read as bezels around black rectangles, and the light appearance gets a dark hole in every tile.

Controls are small parts inside the tile. The Light 2×2 shows its state three times (LED, well, button word), and its only target is a 34 px button. Touch targets have a 44 CSS px floor, which is about half a grid cell (1u is about 70 × 69 px at 100% on 800 × 480). The slider is a native range input with a thin thumb and no vertical form.

Home control surfaces such as iOS Control Center make the whole tile the control and show state on its surface. The SPEC-01 primitives on the moodboard keep their LCD well for dense readouts only. ADR-031 already plans templates and a `capsule` shape, so most of the change fits format version 2.

## Decision

### The surface is the control

A control tile is the control from edge to edge, and its surface shows the state. Labels, icons and values sit on the surface and never take touches of their own. A tile that mixes information and actions (Media, Climate) divides into regions, each a target sized by the 1u guideline, not necessarily full height or full width.

| Template | Gesture | State |
| --- | --- | --- |
| Switch (1×1, 2×1, 2×2) | Tap anywhere | Off is the standard surface; on is the lit surface |
| Icon switch | Tap anywhere | Neutral surface; the icon chip is lit when on. For locks and crowded switch rows |
| Button | Tap anywhere | Press darkens the surface and sinks it 1 px |
| Slider, vertical or horizontal | Relative drag anywhere; tap toggles if the capability has power | Edge-lit level: a glowing key-colour line at the value over a faint key tint |
| Stepper | Tap a half; hold to repeat | Value on the surface |
| Mode | Tap a segment | Flush full-height segments split by hairlines; the selected one is lit |
| Readout | None | Large Geist Light value and mono label on the surface |

A slider takes any drag that starts on it, horizontal ones included, so page swipes start on other tiles, gaps or the edge zones ([ADR-029](ADR-029-display-navigation.md)).

### Targets

Targets aim for about 1u, one grid cell, which scales with zoom. This is a guideline, not a validation rule. A row may fit three targets in 2u (media transport and similar rows). 44 CSS px stays the floor.

### Wells are for screens

The well holds dense data only: charts, dot matrices, hourly forecasts and lists. A single value, a ring or a control state never sits in one. Solid wells are near-black in dark and a light recess in light; Glass wells are smoked.

### Shapes

Switches, buttons, steppers and sliders that are one row or one column are capsules (a circle at 1×1). Mode tiles and information tiles are rounded rectangles at every size. Corner radius follows the display's corner scale.

### Finish

| Part | Dark | Light |
| --- | --- | --- |
| Standard surface | Satin gradient lit from the top, 1 px top highlight, soft shadow | Satin light gray, white highlight |
| Rim | Glass rim: bright top left, fading through the sides | White highlight rim, no dark edge |
| Lit surface | Key colour at mid lightness, dark text, faint key glow | Same, slightly lighter |
| Glass | Smoked | Frost |
| Depth | Controls sit flush; depth appears only on press | Same |

The key colour marks what is lit: the lit surface, the icon chip, LEDs and level edges. Lit, lit text, lit icon and edge colours derive from each key in OKLCH, so every key preset gets its own lit tile.

### Type and spacing

Labels use Geist Mono 11. Supporting text uses Geist 13, names Geist 14 or 16 semibold, and values Geist Light at 24, 32 or 40. Content sits 14 px in (16 px in capsules), and the top and bottom lines of 2×2 and 4×2 tiles align across a page. Icons are 24 px, or 20 px inside a 40 px chip.

### Custom backgrounds

A widget may set its own background: an album colour for Media, a condition colour for Weather, or a brand colour. The colour is clamped to mid brightness (OKLCH lightness about 0.40 to 0.52, chroma up to about 0.10), so white text passes 4.5:1 on both themes. The system lays the satin finish on top. The theme, Tinted rendering and the key colour don't change it. Glass keeps it at about 85% with blur, and Low power drops the sheen.

### States, gestures and accessibility

| Case | How comparable systems handle it | Rule |
| --- | --- | --- |
| Stale, unavailable, pending, failed and read-only | Apple Home greys the tile and shows "No Response"; Home Assistant shows "Unavailable" and disables the tile | Stale and unavailable dim the whole tile to 45% and drop the lit tint to an outline; pending flips at once and shows SENDING after the delay; failed returns to the reported state with its tag; read-only keeps the state and drops pressed depth |
| 1×1 switch state | Control Center changes the glyph as well as the fill | Use Fill where it changes shape. Line-only Material glyphs keep their outline and use the surface or chip to show state ([ADR-037](ADR-037-split-icon-system.md)) |
| Swipe starting on a switch or button | Control Center pages over buttons; sliders keep the drag | Only sliders capture drags. A drag starting on any other control pages and doesn't fire it |
| Slider maths | Control Center: the full tile length covers the full range, relative to where the finger starts | Full tile length equals the full range; values snap to the capability's step; the value shows large while dragging; one command on release, plus throttled updates while dragging for lights |
| Slider at zero | Apple Home and Home Assistant treat brightness 0 as off | Dragging to 0 turns the light off; tapping restores the last level |
| Stepper commands | Home Assistant debounces the climate target | Taps and hold-repeat update the number at once and send one command about 600 ms after the last change |
| Mixed or group state | Apple Home shows a count; Home Assistant shows an indeterminate state | A mixed state: half-lit surface plus a count label such as "2 of 4" |
| Colour lights | Apple Home tints the tile with the bulb's colour | Optional: a colour light's lit tint follows the bulb colour, clamped like custom backgrounds, with the key colour as fallback |
| Night dimming and Ambient | iOS StandBy dims and shifts red at night | In night dimming the lit tint drops to a low-lightness version and glows turn off |
| Rendering cost | WidgetKit has no blur; Material avoids layered shadows | Low power drops the glows, background blur and second shadow; [HAK-106](https://linear.app/haku-displays/issue/HAK-106) measures the finish within the render budget |
| Accessibility semantics | WidgetKit and Glance map controls to switch and slider roles | Surface controls expose switch, slider and spinbutton roles with value and label; arrow keys step sliders and steppers; the focus ring wraps the whole tile |
| Contrast with any key | Material derives on-colours from its tonal palette | Lit text and icon are derived and checked for 4.5:1 against the lit tint for every preset and any custom key |
| Right-to-left and long names | Platforms mirror horizontal sliders | Horizontal fill grows from the start edge; names originally truncated on one line. See the compact names amendment below |
| Visual regression | — | Renderer fixtures for each template in four themes and five keys |
| Existing v2 packages | — | The `value` default changing from a well to the plain surface changes the look of v2 packages already published; note it in the release notes (there are no third-party installs yet) |

### More drawer (next slice)

> Superseded by [ADR-039](ADR-039-more-drawer-system-drawn-rows.md): the widget declares drawer rows as data and the system draws a centred drawer; there is no `detail` layout.

A widget may declare a `detail` layout for settings that don't fit the tile, such as mode, fan and swing on Climate. A More control or a long-press opens it; on a slider, holding still for about 500 ms opens it and moving starts the drag. The system draws it: anchored beside the widget, iOS context-menu style, when it fits next to the widget at the current zoom, and full screen otherwise. Drawer controls use the SPEC-01 treatment: a recessed segmented track with a raised thumb and LED labels, raised selects with a recessed chevron, and keycap buttons with a lip. Tiles stay flush.

## Changes to format version 2 and the renderer

Footprints are already free-form up to 12 × 12, so 1×2, 1×3 and 4×1 need no contract change.

| Area | Change | Slice |
| --- | --- | --- |
| `value` node | Draws on the surface; the hard-coded well goes | This |
| New `well` layout node | An inset screen for charts, lists and dot matrices; counts toward the render budget | This |
| `toggle`, `slider`, `stepper`, `button` | Optional `content` children. When a control is a layout's root it becomes a surface control and draws its children on the surface. One per layout | This |
| `toggle` | Optional `chip` presentation for the icon switch | This |
| `slider` | Adds `axis` (`horizontal`, `vertical`) and optional `tap` (a toggle action and value) | This |
| `stepper` | Adds `axis` for left and right or top and bottom halves | This |
| Container shape | `capsule` is the default for one-row and one-column control templates; information layouts default to `standard` | This |
| Container background | Author backgrounds are clamped and kept in every surface and rendering mode | This |
| Style tokens | Add lit (top, bottom, text, icon), edge, level tint, satin (top, bottom), pressed, highlight, rim, hairline, chip and smoked well; `--hd2-touch` becomes the cell size with the 44 px floor | This |
| Type roles | `display` moves to Geist Light; `caption` stays Geist Mono | This |
| Validator and SDK preview | The preview warns when a target is below the guideline. Validation never rejects for target size | This |
| `@haku/sdk` templates | Switch, IconSwitch, Button, Slider, Stepper, Mode, Readout, Media | This |
| New `segmented` control | Sends one value from a fixed list, with options bound from the report. Needs enum string arguments in the control rules | Done ([HAK-142](https://linear.app/haku-displays/issue/HAK-142)); drawer look in [HAK-143](https://linear.app/haku-displays/issue/HAK-143) |
| New `more` node and `detail` layout | The drawer composition, at a fixed width, under its own render budget. Distinct from the existing `interactive` variant | Superseded by [ADR-039](ADR-039-more-drawer-system-drawn-rows.md): a `more` node and a `drawer` of rows |
| Standard capability `climate.control.v1` | Current and target temperature, power, mode, fan mode, swing, and the supported lists, with an action for each; Home Assistant mapping; a Climate template | This (mode, fan and swing in the drawer: Next) |

### Amendment to ADR-031

ADR-031 lets the system replace an author background in Glass, Tinted or Low power. This ADR keeps custom backgrounds in all three, clamped to mid brightness, with the satin finish laid on. It also adds a `well` node and surface controls to ADR-031's primitives, and, in the next slice, `detail` layouts and the `segmented` control.

## Consequences

- Built-in widgets are rebuilt on the templates: Light becomes a vertical slider tile with tap to toggle, Lock an icon switch, and Clock, Today, Weather and Blinds lose their wells. Weather 4×2 keeps a well for the hourly forecast only.
- [HAK-119](https://linear.app/haku-displays/issue/HAK-119) (visual polish) carries the renderer and built-in work. [HAK-99](https://linear.app/haku-displays/issue/HAK-99) (light brightness) lands on the slider tile.
- The OKLCH clamps for lit tints and custom backgrounds are tuned while building, against every key preset and wallpaper on the reference display.
- The design direction changes: the tile anatomy loses the default readout well, and "the accent is an LED, not a fill" becomes "the key colour marks what is lit".
- Haku Theme and Haku Key libraries gain matching swatches. They are added in the library source files; publishing them to Haku DS and relinking the Widget language v2 boards is pending.
- Gesture handling grows: relative drag, sliders taking horizontal drags ahead of page swipes, and (next slice) long-press for the drawer. Needs testing on the reference display.

## Amendment, 3 December 2026

Nested regions. A region was a child of the root horizontal stack, so a tile could hold regions in one row only. A node may now also be a region when it is a child of a horizontal stack that is a direct child of a vertical root. A region still owns its whole box to the edges. A vertical stepper region steps up in its upper half and down in its lower half, so a tile can lay out rows of regions, each with its own touch target.

The rule stays shallow on purpose. A region deeper than that, or under a horizontal stack inside a horizontal root, is rejected with "Only children of the root horizontal stack, or of a horizontal stack directly inside a vertical root, can be regions." The renderer already treats any control with `content` as a region; the stylesheet's region geometry (zero gap, stretch, the hairline, the half split and the edge bleed) now also applies to a horizontal row directly inside a vertical root. That row takes an equal share of the tile's height and bleeds to the tile's side edges, and to the top edge if it is the first row or the bottom edge if it is the last, so each region fills its quadrant. The Haku icon set gains `chevron-up`, `chevron-down`, `climate-auto` and `heat-cool` for the climate controls.

## Amendment, 4 December 2026: segmented control

A `segmented` node sends one value from a list ([HAK-142](https://linear.app/haku-displays/issue/HAK-142)). It takes `input`, `action` and `value` like any control, `options` as an expression (a bind to a list of text, a list setting, or `default(...)` of the two), an optional `where` evaluated with `item` and `index` in scope, and `limit` (2 to 8 at the time of this amendment). The current `value` is lit; a tap lights the segment at once and sends the option as the action's one argument. A value outside the options lights nothing, and every segment can still be pressed.

Enum arguments. The action's argument must take text. When that argument is an enum, each source of the options is checked on its own, every branch of a `default(...)` included: a report field whose elements are an enum, a list setting's fixed choices, or a list setting whose choices come from such a field must offer only values the argument takes, else the validator rejects it with "{source} offers {value}, which {action} doesn't take." A source of free text passes against an enum argument: the device and the server reject a value the action doesn't take.

Labels and icons. A segment shows its label: from `labels` (up to 16 options to names of up to 16 characters), else the fixed choice's label when the options are a list setting, else the option capitalised, or as given with `case: "original"`. `icons` maps options to Haku icon names, else a fixed choice's icon is used. `show` is `label` (default), `icon` or `both`. An icon-only segment names itself by its label for screen readers and shows its label when it has no icon. `iconSetting` names an `optionIcons` setting (ADR-035, 4 December amendment) whose picks win over `icons`; a pick that is not a Haku icon name is ignored. `show: "icon"` is rejected unless `icons` or `iconSetting` is given or the options come from a list setting whose choices have icons.

Tile look. Segments are flush and full height, split by hairlines, the current one on the lit gradient; as a layout's root the control fills the tile edge to edge. It is a radio group with roving focus: the arrow keys, Home and End move focus and Space or Enter chooses. A segmented node is rejected inside surface content or a repeat, and counts `limit - 1` extra nodes against the render budget.

Mode 1.2.0 draws its options as a segmented control with `case: "original"`, at most five, following the device unless the Owner chose a list. Common climate mode names (`auto`, `cool`, `heat`, `heat_cool`, `dry`, `fan`, `fan_only`, `off`, `eco`, `sleep`) draw an icon over their label (`show: "both"`), with `fan_only` and `heat_cool` named "Fan" and "Heat/Cool" as Climate names them; any other option, such as a fan preset, shows its label alone. Mode 1.3.0 ([HAK-151](https://linear.app/haku-displays/issue/HAK-151)) adds an Icons setting read by `iconSetting`, so the Owner can give any option an icon, or replace a built-in one. Mode 1.4.0 drops the built-in icons and names: they come from the device's report instead ([ADR-036](ADR-036-device-parts-and-option-icons.md), [HAK-153](https://linear.app/haku-displays/issue/HAK-153)), so a fan's `auto` no longer draws the climate icon. Climate's mode chips stay `button` chips. The SPEC-01 drawer treatment (recessed track, raised thumb) waits for the `detail` layout in HAK-143.


## Amendment, 5 December 2026: segmented layouts

A `segmented` control accepts a limit from one to ten and an optional arrangement (`row`, `stack`, or `balanced`). The default is the original row. Stacked segments fill the tile in equal rows. Balanced segments use one row for up to three choices and two for four or more. The first row gets the extra choice when the count is odd. Row splits keep one radio group, the same rounded tile, and the existing flush segments and lit treatment.

The platform checks touch fit against the tile's actual CSS size at its display zoom. A row of five needs at least 220 CSS px of width, and two rows need at least 88 CSS px of height. Preview warnings apply the 44 CSS px floor to segments and other controls. The layout limits still apply after filtering the options and before rendering. See the [SDK presentation specification](../sdk/presentation.md#display-additions-3-december-2026).

## Amendment, 5 December 2026: names on small tiles

Named surface controls can use two name lines with the existing type ramp. A 2×1 control with `contentLayout: "named"` has 6 px block insets at reference zoom. The name sits beside the icon, with a separate line for the state or reading. If the calibrated height cannot hold both name lines, the name uses one complete line. A named 2×2 stepper reserves width for its plus glyph. See the [SDK presentation specification](../sdk/presentation.md#authoring-and-primitives) for the template option and [widget catalog](../design/widget-catalog.md#names-on-small-tiles) for built-in coverage.

## Amendment, 6 December 2026: superellipse corners

Accepted by the project owner on 6 December 2026. Where the browser draws CSS `corner-shape` (Chrome and Edge 139 and later, which covers the Chromium kiosk), rounded rectangles use the squircle curve, `superellipse(2)`. A squircle at the same radius looks almost square, so its radius grows by a boost of 1.75: at that size it removes about as much of the corner as a circular corner does. Browsers without `corner-shape` (Safari and Firefox today) keep circular corners at today's radii, and nothing else changes for them.

- The boost multiplies the corner size the display already computes from the grid scale and the Corners setting, so every scale and every Corners step keeps its meaning. The renderer exposes the drawn radii as `--hd2-corner` and `--hd2-corner-inner`. `--hd2-corner-boost` is 1.75 under `@supports (corner-shape: squircle)` and 1 elsewhere.
- Only a named list of rounded rectangles takes the curve: tiles and their rims, wells, inner buttons and steppers, images, rounded-square shapes, the More drawer and its controls, the widget placeholder and runtime panels, and the Display Runtime Settings page. Capsules, circles and pills stay round, because a squircle with a capsule's radius draws a flat-ended rectangle, not a pill. Capsule tiles later took a continuous outline of their own (see [continuous capsules](#amendment-6-december-2026-continuous-capsules)).
- `corner-shape` is not inherited, so an overlay that copies its parent's radius with `border-radius: inherit` also takes `corner-shape: inherit`.
- Low-power displays keep squircles. Low power still drops the blur, the second shadow and the glows.
- Studio's previews use the renderer and match the display in the same browser. The editor's selection, hover, attention, parked and drop outlines and the resize handle take the same shape and boost.

## Amendment, 6 December 2026: concentric corners

Accepted by the project owner on 6 December 2026. Content inside a tile rounds concentrically with the tile, as SwiftUI's `ConcentricRectangle` does: its radius is the container's radius minus the distance from the container's edge, and never less than a floor.

- A container sets `--hd2-concentric` for what sits at its content edge. A tile sets it to its corner minus its 14 px inset. A well is a container too: its own corner is concentric with the tile (minus 8 px where it bleeds out beside other content in a row, minus 14 px elsewhere), and it sets `--hd2-concentric` to its corner minus its 10 px padding.
- Images and album art, the pending placeholder, glyph-button target regions and stepper buttons draw with `--hd2-concentric`. At the reference size and Standard corners, that is 28 − 14 = 14 px where squircles are drawn, and the floor elsewhere.
- The floor `--hd2-corner-min` is 4 px, scaled by the grid, the Corners setting and the squircle boost like every other radius. Content too far inside its container to resolve a concentric corner uses it. With circular corners (16 px tile, 14 px inset), most content sits at the floor.
- Inside a capsule, concentric content is round.
- The subtraction comes after the squircle boost, so concentricity holds at every Corners step and grid scale.

## Amendment, 6 December 2026: continuous capsules

Accepted by the project owner on 6 December 2026. Capsule tiles keep circular ends, but the straight edges bend into them gradually, as iOS draws its capsules, instead of meeting the circle at a corner where the curvature jumps.

- The outline comes from oubble/corners (MIT): each quarter is a cubic Bézier transition, then a circular arc of half the short side, R. The transition starts 0.4154·R before the circle's tangent point and meets the circle 0.5976 rad from the end's middle, with handles 0.2591·R and 0.3102·R. Those constants were fitted to a native iOS capsule. Below an aspect ratio of 1.4154, the transitions shrink together, so a square stays an exact circle.
- The curve lies inside the round pill everywhere, by at most 0.02·R at the shoulders. Each end is still a true half circle.
- The renderer clips a capsule tile to the outline (`clip-path: path()`), and draws its glass rim as a ring of the same outline. It measures the tile with a `ResizeObserver`, so the outline follows the grid scale, any size and either orientation.
- The clip would take the tile's shadow and focus ring with it. They move to an empty round pill under the tile (`.hd2-capsule-shadow`), inset by 0.025·R so that no unshaded crescent shows at the shoulders. It takes the tile's shadow in each state (resting, lit, custom colour).
- 1×1 tiles stay circles. Rounded rectangles keep their squircles. Content inside a capsule stays round.
- It does not depend on `corner-shape`, so every Chromium build draws it, low power included. Without `ResizeObserver`, tiles stay round pills.
- Studio's previews use the renderer, so they match. The editor's selection and drop outlines stay round pills: they sit outside the tile, where the two shapes differ by under a pixel.

## Amendment, 6 December 2026: covers and the attention tone

Proposed on 6 December 2026 and accepted by the project owner on 7 December 2026. The cover widgets ([ADR-033 amendment](ADR-033-generic-controls-and-basic-widgets.md#amendment--covers)) need a few drawings the renderer owns. Locks and the alarm panel will reuse the attention tone and the action cases. Design reference: Haku DS, "Catalog · Controls · HA proposal", directions B to E.

- **Slats.** A vertical surface slider at the layout root takes `presentation: 'slats'`. The closed amount hangs from the top as repeating slats in the level tint, down to the lit edge. The value is still the open amount. A tap or drag puts a solid target line under the finger (absolute mode), while the slats stay at the reported level. On release the line turns dashed and stays until the reported level reaches it or the device stops moving (the `stop` condition ends); the device's target isn't reported, so only a target set from the tile shows. When the slider is fully open, the edge is hidden.
- **Stop chip.** A surface slider takes `stop: { action, when }`. While `when` holds, the system draws a lit Stop chip in the top trailing corner, and the first row of content leaves room for it. The chip sits beside the surface, not on it, so its touches never set the level. Its action takes no arguments and is sent at once. Content still holds no controls.
- **Action cases.** A button takes `actionCases: { value, cases }`. It sends the case for the value, or `action` for any other value. One target can open a closed door, close an open one and stop one that is moving. Every case must be an action of the input's capability with no required arguments the button doesn't pass. The server declares each case's action for the binding.
- **Lit Stop.** `accent` on a round or pill button lights it with the key colour, as a lit tile is lit. A cover's Stop uses it, so the arrow for the way it moves turns into a lit Stop and there are never three buttons. Stop is always drawn filled, like the media transport glyphs. *Amended 24 December 2026 (HAK-602): the filled buttons are a default set with four looks (accent, regular, quiet, danger), a small size, busy and disabled states and an optional second tap. In the widget SDK a lit Stop is `look: 'accent'`. See [Buttons](../sdk/widgets/README.md#buttons).*
- **Rings.** A `ring` takes `indeterminate`. While it is true, the ring draws a quarter arc that turns, for something moving whose progress isn't known. Reduced motion and Low power keep the arc still. A ring overlaid on a chip draws just outside the chip, with no track.
- **Chip icons.** An `icon` takes `chip: true` to sit in the 40 px round chip outside an Icon switch, such as a cover's or garage door's glyph.
- **Attention tone.** `container.attention` turns the tile amber while it is true. The tile is an amber wash over the finish with an amber rim, and chips turn amber with a dark glyph. Text keeps the appearance's colours. Stale and unavailable tiles never show it, so old state never warns. Amber is for a state worth noticing, such as a garage door left open, a door unlocked or an alarm pending. It is not for failures, which keep the status marks.
- **Gliding levels.** Surface slider levels, range fills, bars and rings glide to a new value over 450 ms (`--hd2-glide`), so a level reported in steps, such as a blind travelling, moves smoothly. Held by a finger, a level follows it at once. Low power and reduced motion set levels at once.
- **Elapsed time.** `format` gains `elapsed`: how long ago a time was, short and in the display's locale ("12 min", "3 hr", "2 days"), for "Open · 12 min".

## Amendment, 7 December 2026: warmth

**Status** · Proposed and accepted by the project owner on 7 December 2026. For the Light and Warmth widgets ([ADR-033 amendment](ADR-033-generic-controls-and-basic-widgets.md#amendment--lights-and-groups)).

- **Lit tint.** `container.litTint` takes a colour temperature in kelvin. While it is a number, the lit surface, its text, icon, chip, level edge and glow are drawn from the warmth colour for that temperature instead of the key colour. Null keeps the key colour, as for a light in a colour mode.
- **Warmth colour.** The renderer maps 2,000 to 6,500 K to an amber-to-cool-white ramp, interpolated in OKLCH, and clamps outside it.
- **Warmth gradient.** A slider (surface or inline) and a drawer level row take `gradient: 'warmth'`. The groove draws the ramp across its range, and a surface slider draws it under its content with a white edge in place of the level fill.
- **Slider limits.** A slider takes `limits` (`min`, `max` expressions), as a stepper does, to narrow its bounds at runtime to what the device reports, such as a light's warmth range.

## Amendment, 9 December 2026: touch floors never change layout

**Status** · Proposed on 9 December 2026 and accepted by the project owner on 11 December 2026. Plan: Media's transport drifted off centre at 75% zoom.

- **Layout scales, the floor widens the hit area.** A tile lays out at its scaled sizes at every zoom. A glyph target in a row is two thirds of a cell wide and its glyph plus 5u tall (46.6 × 44 px at 100%), and the More button at the end of a top row is a chip plus 1u. Where the box is under 44 CSS px (75% zoom), an invisible area centred on the glyph widens the hit area to 44 × 44 without moving anything, as pill and chip buttons already did. Where two hit areas overlap, the later target takes the overlap.
- **Why.** Laying out at the floor made a target 44 px at 75%, while the row around it shrank with the zoom. Media's rows of five targets (shuffle, the transport, repeat; power and More on `main`) no longer fit. Flexbox then squeezed the stack around play/pause, so the glyph spilled onto Next and Power overlapped Previous.
- **Checked by.** `display-zoom-fit.visual.ts` loads the built-ins, Media, Covers and Lights boards at 75% and 100%. It fails where targets collide, a row is narrower than its own target, or a target leaves its tile. The display fixtures take `&zoom=`.
- **At other zooms.** 100% and 125% are unchanged to the pixel. At 200% a glyph target's box is now twice its 100% size, as everything else is. Before, it was 48 px tall, the size of its glyph. Rows with glyph targets sit up to 4 px tighter.

## Amendment, 11 December 2026: bare tiles

**Status** · Proposed on 11 December 2026 and accepted by the project owner on 12 December 2026. Plan: removable widget backgrounds (Clock and Date first).

- **What.** A widget may let an Owner remove its background. It declares a `background` setting ([ADR-035 amendment](ADR-035-declared-settings.md#amendment-11-december-2026-removable-background)); with it off the tile is **bare**: no satin fill, glass blur, rim or shadow, in Solid and Glass alike. Its content stays at the shape's inset (`--hd2-pad`, or `--hd2-pad-capsule`), so turning the background off moves nothing and it still lines up with the tiles beside it. A Full Page layout was already bare and is unchanged.
- **Shapes.** A bare tile keeps its corner shape for focus and Studio outlines. A bare capsule skips the continuous capsule clip and its shadow element: there is nothing to clip, and the clip would cut the text halo at the ends.
- **Legibility.** _Replaced on 30 December 2026, see the amendment below._ Bare text sits on the page background, not on a surface, so it follows that background rather than the appearance. The grid works out a backdrop tone, light or dark (`backdropTone`): a solid colour by its luminance, a shader by the average of its colours, an image by its average colour darkened by the page's dim, and no background by the appearance. An image not yet read counts as dark under a dim of 40% or more. A bare tile takes the Solid text colours of that tone (`--hd2-bare-*`) with a soft halo of the opposite tone under its text for busy patches of an image; Low power keeps one layer of the halo. The Display Runtime passes the page's background to the grid even where it draws it behind the pages.
- **Read-only faces only.** Lit, attention, a warmth tint, a widget background, a surface control and the More drawer all rely on the surface, so a package that declares a `background` setting may declare none of them. These may be relaxed one at a time later.
- **Studio.** A bare tile is still its whole cell area for selection, drag and resize. While it is neither hovered nor selected its ring shows as a faint dashed line, so a tile with no surface can still be found.
- **First widgets.** Clock 3.2.0 and Date 3.2.0 (migration 0086). Their background starts on, so placed widgets don't change.

## Amendment, 30 December 2026: text on page backgrounds

**Status** · Chosen by the project owner on 30 December 2026 from mocks (HAK-827). Replaces **Legibility** in the bare tiles amendment.

- **What.** Dark text with a white halo looked outlined. Text right on a shader or an image, in a bare tile or a Full Page, is now always white over a soft shadow.
- **Shade.** `backdropTone` still reads the background's lightness. A light one is `shaded`: the host draws a 25% black layer over it (`BackgroundShade`). Only a page that shows such text gets the layer (`showsTextOnBackground`); a page of ordinary tiles keeps its background as it is. A Full Page widget that brings its own background is unchanged.
- **Colour.** On a shaded background the key colour is a pale tint of its hue (`paleKey`), and secondary text is nearly white. Tertiary text is firmer on every bare tile.
- **Flat colours.** A solid colour takes the text that reads best on it, dark on a light one and white on a dark one, and is never shaded. The plain canvas without a background follows the appearance. Dark text has no halo.

## Amendment, 31 December 2026: raised slider levels

**Status** · Chosen by the project owner on 31 December 2026 after four rounds of mocks drawn by the real renderer (HAK-832). It replaces the edge-lit level in the table above.

- **Ruler.** Its gap is the same from every edge it is near. The tick at the level stands tall and stays shown at the lowest and highest level, where the level clears or fills the tile. The start, middle and end ticks are brighter.
- **Level.** A raised, lit piece lies on the tile. A lit tile keeps a deep shade of its own colour, so the level is what looks lit. Words are drawn in the ink of whichever they are on.
- **Warmth** keeps its gradient tile, with the same ruler. A dot in the selected colour marks the level, and grows to the middle of the tile while it is dragged. The gradient runs the length of the ruler, so each tick stands on its own colour.

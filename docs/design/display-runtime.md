# Display Runtime

**Status:** Current presentation guidance, updated 24 November 2026. It follows the [design direction](direction.md); geometry and behaviour come from the [display system](../architecture/display-system.md) and the accepted ADRs.

Give the calibrated page to the widgets. Keep page navigation, connection status and settings available without a permanent Studio-style shell. Choose type and target sizes for the viewing distance, pixel density and input method: a wall screen needs hierarchy and breathing room, a compact touchscreen needs usable controls and limited content.

## Grid and footprints

The [display system](../architecture/display-system.md) owns geometry. The 800 × 480 CSS px reference uses 10 columns × 6 rows with 12 px padding and 8 px gaps, so cells are about 70 × 69 px and the pitch is 78.4 × 77.3 px. Other screens and zoom levels get a [generated grid](../decisions/ADR-028-display-zoom.md#generated-grids). Placements keep their geometry through loading, offline states, errors, viewport changes and changing values. Portrait displays use their own layout under [ADR-019](../decisions/ADR-019-display-level-orientation.md).

| Footprint | Size at 800 × 480 | Useful content |
| --- | --- | --- |
| XS · 1×1 | 70 × 69 | A short value, a binary state or one action |
| XS wide · 2×1 | 149 × 69 | Icon, short label and value, or a single control |
| S · 2×2 | 149 × 147 | Identity, primary value or state, and one action or supporting item |
| M · 4×2 | 306 × 147 | A primary value with a few supporting rows or one small chart |
| L · 4×4 | 306 × 301 | A bounded list, chart, artwork or set of controls |
| XL · 6×4 | 462 × 301 | A focal composition with distinct regions |

Type comes from the `Display/*` text styles in the [tokens](handoff/tokens.json): numerals at 40, 64 and 96 px, body 18, title 24, mono labels 14 and captions 13. Follow the long-value rules in the [design direction](direction.md#display-runtime): values never wrap, labels truncate on one line, titles get two lines, and units scale instead of the type shrinking.

### Screen size and calibration

A new display has no screen size. Pairing opens the Calibrate screen: corner marks and the grid generated for the measured screen at 100% zoom. "Use this screen" writes that grid into the draft, in the orientation the screen's shape suggests (the first one becomes the default), and records it in Activity. Calibrate on the display's settings page does the same later. Nothing changes on the display until someone publishes in Studio.

Calibrating a screen of a shape the display has no layout for, while it has one for the other shape (a portrait display now on a landscape screen), opens Calibrate as "This screen is landscape", with both screens drawn to scale. Switch to landscape, the main choice, moves every page onto the new grid like a size change and removes the portrait layout; the new shape becomes the default. Keep both layouts adds a landscape layout beside portrait, started from the portrait one, for a screen that rotates. Studio's Display inspector lists the layouts under Screen: each can be removed (it asks first, saying how many placements go; widgets stay on their pages) while another remains, and a display with one layout can add the other.

Recalibrating (or changing the size or zoom in Studio) moves the layout onto the new grid. Widgets keep their footprint and their position scales with the grid, so a widget in a corner stays in that corner. A widget that would clash takes the nearest free spot, and only a widget with no room left moves to the work board, which publishing leaves out. Until a size exists, the Studio editor shows "Pair the display to measure its screen" with a size menu. An open editor picks up a recalibrated draft by itself, checking every few seconds: a clean draft reloads, unsaved edits move onto the new grid and are kept, and a toast says the new grid and how many widgets are unplaced.

## Tile anatomy and surfaces

A tile is a satin surface with content; a control tile is the control from edge to edge and shows its state on the surface ([ADR-032](../decisions/ADR-032-surface-controls-and-widget-finish.md)). A recessed well holds dense data only. Targets aim for about one grid cell, never below 44 × 44 CSS px. A glyph button or inline slider takes only its visible height and its target reaches past the row; rows that hold targets sit at least 44 px apart, centre to centre ([ADR-038](../decisions/ADR-038-inline-sliders-groove-and-bar.md)). Keep digits aligned as they change, and give labels explicit line limits.

Corners follow the display's Corners setting and grid scale. Where the browser draws `corner-shape`, rounded rectangles are squircles at 1.75 × that radius, while circles and pills stay round. Capsule tiles keep circular ends that the straight edges blend into, as iOS draws them, in every browser ([continuous capsules](../decisions/ADR-032-surface-controls-and-widget-finish.md#amendment-6-december-2026-continuous-capsules)). Other browsers keep circular corners ([ADR-032, 6 December 2026](../decisions/ADR-032-surface-controls-and-widget-finish.md#amendment-6-december-2026-superellipse-corners)). Draw a new rounded rectangle with `--hd2-corner` and `corner-shape: squircle`, and give any pseudo-element that inherits the radius `corner-shape: inherit`. Content inside a tile or well is concentric with it: images, album art and inner buttons use `--hd2-concentric` with `corner-shape: var(--hd2-concentric-shape)`, which is the container's radius minus its inset, never below `--hd2-corner-min` ([concentric corners](../decisions/ADR-032-surface-controls-and-widget-finish.md#amendment-6-december-2026-concentric-corners)).

Inline ranges draw from the `--hd2-range-*` tokens: the groove's fill and inner shadow (the Glass well on dark Glass), its 14 px resting and 18 px held sizes, the bar's 4 px and 10 px, and `--hd2-range-level-color`, the content colour, for the level. A widget declares the footprints it supports.

| Surface | Use |
| --- | --- |
| Hardware | Light or dark satin tiles; wells only for dense data. The default. |
| Glass | Translucent blurred tiles over a background, with opaque wells. Readability follows the [Glass scrim rules](handoff/glass-scrim.md), including the opaque fallback. |

The surface is chosen per page. Themes, page backgrounds and widget content stay separate.

## Data and command states

| State | Treatment |
| --- | --- |
| Loading | Keep the final layout and show a quiet skeleton on first load. Keep prior content when refreshing. |
| Live | Show reported data and the controls the integration allows. |
| Stale | Keep the last reported value, dim it to 45% and show the STALE tag. After an offline restart this follows the accepted cache behaviour. |
| Unavailable | Show NO DATA in the same footprint. A device outage keeps the widget in place. |
| Setup required | Show SETUP and a short hint to finish in Studio. |
| Read-only | When the Owner hasn't allowed device control ([ADR-018](../decisions/ADR-018-integration-write-policy.md)), show live state as a readout without a pressable look. |
| Command pending | Reflect the requested state immediately, for every control (switches, levels, steppers, modes); show Sending only after 3 s. A pending command never blocks the control: further changes are kept and the latest is sent when the command settles. The control keeps showing the latest value asked for until a report matches it or its command finishes, so reports for earlier taps never show. Sliders send at most every 500 ms while dragging, steppers 500 ms after the taps stop. |
| Command outcome (control) | When a command fails, gets no reply or reports a different state, the control shows the device's reported value again, with the outcome. |
| Command outcome | FAILED (danger), NO REPLY (outcome unknown), MISMATCH (the reported state differs) and CANCELED (expired after 8 s; keep the last reported state). |

A layout with a state line binds it to `status`: while the widget has a status (Sending, Rejected, Stale, No data and the rest) the line shows it, led by a tone dot, in place of the state, and the tile carries no tag. A layout without one shows a small mark in the top end corner, inside the corner's curve and outside the content, so it never covers a name, value or control: a triangle for a warning, a crossed circle for a failure, a dot for the rest. Its words stay in the accessible name and tooltip. A stepper with no reported value shows a dash, not the range's minimum, and waits for a value before stepping.

The [display contract](../decisions/ADR-012-mvp-display-contract.md) governs cache, readiness and commands. Don't re-enable a control until the display has fresh state and the server allows the action. Status always carries a word or icon, never colour alone. The renderer uses Material Symbols Rounded. Lit switches, sliders and chips use Fill. Line-only Material glyphs keep their shape in both switch states ([ADR-037](../decisions/ADR-037-split-icon-system.md)).

## Chrome

- Pages follow the finger, a mouse drag or a two-finger trackpad swipe, and snap (ADR-029). A drag may start on a widget button; it pages and the button isn't pressed. Sliders and steppers keep their own drags.
- A release pages if it moved 120 px (18% of a narrow screen), or if it was a flick: faster than 0.35 px/ms over its last 100 ms and at least 16 px. A flick back against a long drag snaps back. A swipe that catches a page still sliding carries on from where it is: a flick goes one page further the way it was thrown, a slow release goes to the nearest page. Past the first page or Settings the page resists. A drag never moves more than a page, so nothing unmounted is uncovered, and pages still sliding out stay on screen when a second swipe pages again. A trackpad swipe releases as soon as its momentum begins (its deltas die away after it has gone 120 px or flick-fast), or 120 ms after its last event; the rest of the momentum never pages again.
- The current page, its neighbours, a page sliding out and Home stay mounted on one track, so a swipe never reloads a widget, a cover or a background, and fetches no snapshot. A Smart rotate or idle page change shows at once and ends any drag. Leaving a Smart rotate page reloads the revision quietly, without marking widgets loading. With reduced motion, pages change at once.
- A new Media cover keeps the old one and its tint on screen until it has decoded; a cover that fails shows the music note.
- A page has one background: what its Full Page widget asks for (the theme canvas, a shader in its artwork's or weather's colours, or its photo), else the page's own, else the display's. A cover follows the same rule. The widget's replaces the wallpaper rather than lying over it, and stays solid when its data goes stale (HAK-569).
- A page's own image or shader background, or its widget's, doesn't slide: it stays in place behind the pages and fades in as its page comes in, over the background before it (between two such pages, the lower stays opaque while the upper fades). The fade runs on the compositor beside the slide, so a busy main thread doesn't hold it back. The display default background stays fixed (a shader holds its frame while pages move), and a solid-colour page background slides with its page. Nothing moves or scales, so crop, focus and dim are as at rest. With reduced motion the new background shows at once with its page.
- While a drag pulls the page aside, the page it would go to follows it in from that side. Pages on the display default background share one background layer that stays still while their content slides; a page with its own background fades in place (below), and Settings carries its own along.
- One glass toolbar floats at the bottom centre: previous, Home, page dots, Settings, next, with icons. It stays hidden at rest and never opens on a tap, so widgets under it always get their taps (HAK-414). A swipe up from the bottom edge opens it: a finger, pen or mouse drag that starts in the bottom 32 px (above the device's safe area, such as an iPad's Home indicator) and moves 32 px up, over a widget too; the click that ends it is swallowed. It closes after 4 seconds, or on the next press anywhere else, which still reaches what it lands on. A page change, or a drag, shows the page dots alone for 1.5 seconds, and they don't take taps. The dots pill and the whole bar are one surface: opening from the dots, the buttons grow out on either side of them, and closing, the bar folds back into the dots, which fade after 0.7 seconds (HAK-428). Appearing from nothing, it only fades in, in its shape. Reduced motion switches shapes at once. Keyboard use opens it and keyboard focus keeps it open; a tapped button's focus doesn't. It stays open on Settings and before any page is published. Sliders and other controls with their own drags keep them; a cover's own bottom swipe zone sits above it.
- Notices (Reconnecting, Offline, Catching up, Rule, Idle return, Calibration) are a glass pill at the top centre over the widgets.
- The display's own chrome follows the display zoom (ADR-028, HAK-433), as the grid does: the toolbar, the status banners, the full-screen messages, Calibrate's panel (its corner marks stay at the screen's edges), a cover's close handle and in-use pill, the plain cover, Settings and the More drawer. Edge gesture zones stay in screen px.
- Settings is the last page, after the last published page (ADR-029). With the household's PIN set in Studio it opens behind a keypad, checked on the display against the server's verifier so it works offline. The keypad is drawn at the display zoom, or smaller where that wouldn't fit above the toolbar, and sits beside the title on short, wide screens. It shows one dot for each digit and checks on the last one; leaving Settings locks it again. Its sections match Studio's settings sheet (ADR-030): Appearance, Background, Screen, Behaviour and About, plus Security, which only says whether a PIN is on, one card each, in a single column; from 960 px wide a section list sits beside it. The page follows the display zoom (ADR-028) like the grid: its contents, select menus and the Unpair dialog are drawn at the zoom, and the widths for the section list and the phone layout (under 480 px) are measured after it, so 150% on a 1280 px screen lays out as 853 px. Calibrate is in Screen; Reload and Unpair are in About, and Unpair asks for confirmation. Settings are saved on the server (ADR-030); the display keeps its last copy for offline use, and values older displays kept in browser storage are imported once. Its controls are coss UI components (`apps/display/src/ui`) at their touch sizes, themed from the display's appearance and key colour. Tailwind loads there without its global reset, and the page loads as its own chunk the first time it opens. The page has no background of its own: a scrim of the canvas at 82% sits in the page-background stack behind the pager and fades in as Settings comes in, like a page's own background, so the display's background shows faintly through.
- The screen saver shows its Full Page widget (Clock by default) after the idle time. The first touch only wakes the display. Idle return, Smart rotate and the screen saver never land on Settings.
- Appearance follows the display's mode. Automatic uses the server's sunrise and sunset schedule, falling back to the custom times past the week it covers. A page's surface and rendering override the display's.
- Night dimming lowers brightness to its level between dark and light times. Widgets stay interactive; they don't switch to their Ambient variant.
- Backgrounds (ADR-005) sit under the widgets: a colour, an uploaded image at the smallest rendition that covers the screen once cropped to fill, or a Paper shader drawn at 30 fps at most. Low power and reduced motion hold shaders on a still frame, and Low power loads the image for the screen's CSS pixels rather than its device pixels. A shader holds its frame while its page moves and carries on from it when the page settles. Without WebGL 2 a shader shows a gradient of its colours.
- Keyboard and remote focus is a 2 px key-coloured ring 4 px outside the widget.

Test bright and dark imagery, low-powered devices and the intended viewing distance. Favour stable values and restrained animation, and keep an opaque fallback for blur.

## More drawer

The More drawer ([ADR-039](../decisions/ADR-039-more-drawer-system-drawn-rows.md)) holds the settings that don't fit on a tile. The widget lists its rows; the runtime draws every drawer the same way. It opens from the tile's More button or a 500 ms long-press, and never in Studio's editor canvas. Design reference: Haku DS, page "More drawer · exploration".

- **Shell:** Base UI's Dialog with Haku's look, centred, 462 px wide at zoom 1, as tall as its rows up to the screen height less 80 px. The whole drawer, type and targets included, is scaled with the zoom (HAK-433), and stays at least 15 px from the screen's sides. It has the widget finish (satin and rim, blurred on Glass), a header with the title over what the widget is ("Climate") and a bare ✕, and a hairline below. The ✕ glyph sits 18 px in, like the title; pointing at it rings it in a faint disc, and pressing deepens the disc and sinks the glyph. There are no footer buttons: each change is sent as it's made.
- **Dim:** black at 32% over an 8 px backdrop blur (coss ui's modal backdrop), fading in and out over 200 ms; a low-power display skips the blur and dims at 65%, and reduced motion skips the fade. Pointer gestures on the drawer and backdrop leave the page underneath still. ✕, a tap on the dim, Escape, or the widget going away closes the drawer. The release of the long-press that opened it doesn't close it.
- **Rows:** sections run top to bottom under small Geist Mono captions. A choice of up to 5 options is a recessed track with a raised neutral thumb and each option's icon over its label, the current one's icon filled; an option with no icon shows its label alone. The thumb slides to a tapped option and follows a drag along the track, choosing the option it is dropped on. Longer choices, and each half of a pair, are raised select rows (caption, current value and a bare next-page chevron). A full-width select row under a section of the same name drops its caption. Steppers have − / + keycaps; toggles a 104×44 switch (Haku DS "Drawer switch · A"): the segmented control's recessed track with its raised thumb, half the width, carrying the row's glyph (power by default). Off, the thumb sits left and the glyph is an outline; on, the thumb slides right in 240 ms, the glyph fills in the key colour and the track takes a 42% key-colour tint over 200 ms. Reduced motion and Low power switch at once. Targets are at least 44 px. A root page taller than the drawer can be scrolls, with a fade on the side that has more.
- **List page:** a select row opens its options in a recessed well, 44 px each, each led by its icon (filled for the current one, an empty slot for an option without one when others have icons), the current one a raised thumb. The header shows a bare back chevron (32 px, 44 px target) and "TITLE · SECTION" over the row's label. The list opens on the current option, scrolls inside the well with a fade on any side that has more (the options fade into the well, whose edge stays solid), and slides back 250 ms after a choice. A drawer whose only row is a long choice opens on its list and stays open after a choice.
- **Motion:** the drawer fades in and out over 180 ms and the dim over 200 ms; its content doesn't slide on opening. Moving between pages slides them in 250 ms while the drawer's height glides from the old page's to the new one's, and the track's thumb slides in 240 ms. Reduced motion and Low power swap pages, resize and move the thumb at once.
- **More button:** at the end of a tile's top row, its 44 px target sits as far from the side (or a region's hairline) as from the top, level with the power chip it mirrors.
- **Sending:** as on the tile: the change shows at once, reverts with the row's status mark if it fails, and every row is disabled while the device is unavailable.

The drawer's parts take their colours from `--hd2-drawer-*`, from the Haku DS boards; its surface, rim, hairline and text use the theme's widget finish.

| Token | Solid dark | Solid light | Glass dark | Glass light |
| --- | --- | --- | --- | --- |
| `--hd2-drawer-well` (track, list, keycap well) | `#0d0e10` | `#d4d4d0` | `#00000059` | `#10121414` |
| `--hd2-drawer-inset` (the well's inner shadow) | `#000000b3` | `#10121433` | `#00000080` | `#10121426` |
| `--hd2-drawer-thumb-top` / `-bottom` | `#3d3f44` / `#2a2c30` | `#ffffff` / `#f7f7f5` | `#ffffff2e` / `#ffffff1a` | `#ffffffe6` / `#ffffffb3` |
| `--hd2-drawer-thumb-highlight` | `#ffffff38` | `#ffffff` | `#ffffff38` | `#ffffff` |
| `--hd2-drawer-raised-top` / `-bottom` (select rows, keycaps) | `#2a2c30` / `#1f2023` | `#f7f7f5` / `#ebebe8` | `#ffffff1a` / `#ffffff0d` | `#ffffffb3` / `#ffffff80` |
| `--hd2-drawer-raised-highlight` | `#ffffff26` | `#ffffffe6` | `#ffffff26` | `#ffffffcc` |
| `--hd2-drawer-led-off` | `#ffffff29` | `#10121426` | `#ffffff29` | `#10121426` |

A lit LED is the key colour (`#54d8f4` by default) with `--hd2-led-glow`, which Low power and night dimming turn off.

## Settings in Studio

Display settings open in a sheet from the display's row menu, its page, the editor's canvas bar (beside the orientation switch, whatever is selected) and the Display inspector's Appearance card (ADR-030). The display-wide background is set only there; the Display inspector no longer repeats it. They save as they change and reach the display over its settings stream, so they never wait for publishing. The sheet groups Look (appearance, surface, widget colour, key colour, corners, Low power), Screen (brightness, night dimming, orientation, fit), Behaviour (Return to Home, screen saver) and About (reported screen). The settings PIN is the household's, so the Owner sets it on Studio's Settings page. Only the Owner sets the household location.

Screen size and zoom are part of the draft, in the editor's Display inspector, because they change the grid (ADR-028). A page can override the zoom in the Page inspector; its grid is generated from the same screen at its own zoom, so swiping between pages can change the cell size. Presets cover 7″ 800 × 480, 10″ 1024 × 600, 1280 × 800 and 1920 × 1080, plus a custom size and the size the paired display last reported. A change keeps every placement that still fits; the rest move to Unplaced on their page, and Studio says how many before it applies the change.

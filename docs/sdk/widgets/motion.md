# Motion

Widgets say **what kind** of change happens, and the host decides **how** it moves. A widget never writes a duration or a curve, so every widget moves the same way, and the host can shorten or remove motion in one place. The plan and the full catalogue are in [28 · Milestone 5 plan](https://linear.app/haku-displays/document/28-milestone-5-expressive-widgets-and-motion-implementation-plan-7ae98310aaba).

## What a widget declares

| Where | Field | Values | Default |
| --- | --- | --- | --- |
| `value`, `icon`, `text` nodes | `transition` | `auto`: the host's motion for that role (a number rolls its changed digits, an icon swaps, text crossfades). `none`: snap. | `auto` |
| Scene marks (line, arc, rect, circle, path, group) | `transition` | `move`: glide geometry, transform and opacity between reported values. `draw`: the same over 480 ms, for a stroke whose `trim` changes. `none`: snap. | `none` |
| Charts | `reveal` | `true`: lines and areas sweep in from the left once, when the chart first comes on screen with its readings, never on data updates. | `false` |
| Scene groups | `sweep` | Continuous clock hands; see [Sweeping hands](graphics.md#sweeping-hands). | none |

In the SDK:

* `snap(node)` sets `transition: 'none'` on a value, icon or text. Use it for content that shouldn't draw the eye as it changes, such as a running timer.
* `glide(mark)` sets `transition: 'move'` on a scene mark, or on a repeat's body.
* `pen(mark)` sets `transition: 'draw'`.
* `value(...)` and `chart(...)` take `transition` and `reveal` as options.

## Host policy

The widget's article carries `data-motion`:

| Level | When | Effect |
| --- | --- | --- |
| `full` | Default | The catalogue motion |
| `reduced` | `reducedMotion` | Opacity only: no movement, scaling or sweeps. Second hands are hidden. |
| `off` | `lowPower` | Every change is instant. All durations are 0 ms. |

Tokens on `.hw` are the only source of timing:

* `--hw-ease-out: cubic-bezier(0.23, 1, 0.32, 1)` for anything arriving;
* `--hw-ease-in-out: cubic-bezier(0.77, 0, 0.175, 1)` for things moving on screen;
* `--hw-ease-state: cubic-bezier(0.4, 0, 0.2, 1)` for a surface that turns on or off;
* `--hw-dur-quick` (150 ms), `--hw-dur-base` (220 ms), `--hw-dur-move` (280 ms) and `--hw-dur-turn` (420 ms, for a list's page).

Rolling digits, scene glides, page turns, and the timers that clear chart motion once it ends, run in JavaScript, so `motion-tokens.ts` copies `--hw-dur-quick`, `--hw-dur-base`, `--hw-dur-move`, `--hw-dur-reveal`, `--hw-dur-turn`, `--hw-ease-out` and `--hw-ease-in-out`. `test/motion-tokens.test.mjs` fails if a token and its copy drift apart, so change both together.

Nothing uses ease-in. Only `transform` and `opacity` animate, plus `stroke-dashoffset` in SVG. Motion only ever bridges a change: the first render is static, so pinned previews and visual baselines stay deterministic.

## Values, icons and text (HAK-252)

| Change | Full | Reduced | Off |
| --- | --- | --- | --- |
| A **number** changes | Only the characters that changed roll, compared from the right so decimals and units stay aligned. New digits come in from below when the value rises and from above when it falls, and the old digit leaves the other way. Each digit is clipped to its line (its full line height, also in text trimmed to cap height), uses base timing with ease-out, and keeps tabular figures, so the width doesn't shift. | Changed characters crossfade | Instant |
| An **icon** changes (name or filled state) | The new icon grows from 0.9 and fades in while the old one shrinks and fades out, in the same box | Crossfade | Instant |
| **Text**, or a value that isn't a number, changes | The new text fades in, quick and ease-out. The old text leaves at once, so different lengths never overlap. | Same | Instant |

* The outgoing digit is drawn from a `data-char` attribute by CSS. The element's text content is always just the new value, and assistive technology never reads the old one.
* After an animation ends, the node renders as plain content again. A change in a hidden element ends itself after 1 s.
* A **number** follows every change, however quick (HAK-702). A change mid-roll carries on from where each digit is, passes the values between and settles on the last one; a change the other way turns round. Taps on a stepper and a live reading flip the same way, and so do the stepper numbers in the More drawer. Under reduced motion a number that changes again within 1.5 s snaps.
* An **icon** or **text** that changes while it is still animating, or within **1.5 s** of its previous change, snaps, so nothing restarts from the old glyph. `snap()` is the explicit way to opt out, for numbers too.
* A node removed mid-change gives its budget slot back.
* A swapping icon sits in one wrapper that stays the same element before, during and after a swap and carries its `data-path` and `data-priority`. Fitting sees one element per icon, and an optional icon hidden to fit stays hidden after a swap.
* At most **24 elements** animate at once in one tile. Any change past that snaps.
* `packages/renderer-react/visual/widget-motion.mjs`, run by `dev/widgets/verify.mjs`, checks each level, that the width holds, the direction, settling back to plain content, numbers flipping through quick changes, interrupted icons and text snapping, and the budget, including its release on unmount, and that an icon hidden by fitting stays hidden through a swap.

## Presses (HAK-783)

The host draws every press; a widget declares nothing. A press goes down in 90 ms (`--hw-dur-press`), comes back over the base duration, and never bounces.

| Under the finger | Full | Reduced and Off |
| --- | --- | --- |
| A tile that is **one button or switch**: the control is the layout's root, or the only shown child of a root column | The whole tile dips to 97% under a light shade | Shade only |
| A **loose glyph** (`plain`), such as play or skip | Dips to 92% and dims | Dims |
| A **shaped button** (round, pill or wide) | Dips to 98% and darkens a little | Darkens |
| A **list row** that is a switch or a button | Dims | Dims |
| A tile that is one **slider** | Shade only, as the finger may be starting a drag | Shade only |

Text in a widget, its More drawer and its notices can't be selected, so a drag or a long press is always a gesture.

A plain glyph that takes another's place, as pause does for play, fades in from 90% over 180 ms.
`packages/renderer-react/visual/widget-press.mjs` checks each of these in a browser.

## Slider levels (HAK-832)

A tile that is one slider draws a ruler and a raised, lit piece up to its level. The host draws both; a widget declares nothing.

| Change | Full | Reduced and Off |
| --- | --- | --- |
| The level passes ticks | The tick at the level stands tall at once; each one it leaves settles back over 260 ms, those passed first a little ahead | Instant |
| The raised piece follows | From tick to tick over 90 ms; over the last stretch to an end, 320 ms | Instant |
| Warmth's dot is dragged | It grows from the ruler to the middle of the tile over 240 ms, and settles back when let go | Instant |

* The first and last tick are only for the lowest and highest level, where the piece clears or fills the tile. The tall tick stays.
* The piece covers the words, so they are drawn again on it in its ink and cut at its edge. That copy is hidden from assistive technology and never measured; it drops the same optional content as the words under it.
* Warmth has no raised piece, as its tile is the scale. A dot in the level's own colour takes the tall tick's place. While dragged it covers the words it passes. The colours run the length of the ruler, so each tick stands on its own.
* `packages/renderer-react/visual/widget-level.mjs` checks this in Chromium, and in Safari's engine with `LEVEL_BROWSER=webkit`.

## On and off (HAK-783)

A tile, chip, switch or segment that lights or goes out changes its surface, rim and glow together over 320 ms (`--hw-dur-state`) with `--hw-ease-state`, which is gentle at both ends. A strong ease-out covers most of the way from dark to pale in its first two frames, which reads as a jump. The ink goes the opposite way, so it turns within 100 ms (`--hw-dur-ink`), 60 ms in, around the moment the surface is mid-tone; slower ink would vanish into it.

* Glyphs follow the ink frame by frame, through `--hw-glyph`. They have no colour transition of their own inside a tile or chip that lights, as it would trail behind.
* A tile's shadows glide only while each state lists them in the same order: inner edges first, then outer shadows.
* Reduced motion keeps this change, as nothing moves. Low power makes it instant.


## Page turns (HAK-674)

| Change | Full | Reduced | Off |
| --- | --- | --- | --- |
| A [paged list](fitted-lists.md#paged-lists) turns its page | The old page slides out towards the tile's edge and fades, and the new one slides in beside it from the other side: from the right for Next, from the left for Previous and for the return to the first page. The two travel together, turn timing with ease-out, so rows never overlap. | The new rows fade in | Instant |

* A tap mid-turn carries on from where the pages are: several quick taps slide past the pages between and settle on the last one asked for. A tap the other way turns round from there. Leaving rows take no taps.
* Only a turn moves: rows of a paged list that come, go or refit with a new report don't slide.
* The count fades in as text does.
* `packages/renderer-react/visual/widget-list-rows.mjs` checks the direction, that the pages stay apart, both other levels, and that nothing is left behind.

## Rows (HAK-735)

Rows of a fitted list with a `key` that neither scrolls nor has pages:

| Change | Full | Reduced | Off |
| --- | --- | --- | --- |
| A row leaves | It fades where it was, and the others move to their new places, ease-in-out | It fades, then the old arrangement dissolves into the new one | Instant |
| A row comes | It fades in once the others have made room | It fades in with the new arrangement | Instant |
| Rows change order | Each moves from where it is drawn, also mid-move | The old arrangement dissolves into the new one | Instant |

* A leaving row is a copy that takes no taps and isn't read out.
* The first draw and a tile that changes size only place their rows.

## Scene glides (HAK-253)

A scene mark with `transition: 'move'` (use `glide(mark)`) eases the **numbers it reads** from where they are to their new values, over `--hw-dur-move` (280 ms) with the ease-in-out curve.

* Glides happen in number space, not in drawn output. A ring whose sweep is `mapClamp(value, …)` glides along the arc, and a group rotated by a value turns instead of shearing through a matrix blend. Everything inside a gliding group glides with it, once.
* A change mid-glide retargets from the current position at the speed the mark is moving, then settles on the new value, so nothing jumps or stops dead. It never passes the values it was heading between.
* A mark follows every report, however soon after the last, as numbers do.
* Clock angles (`$clock.*Angle`) take the short way round: 354° to 0° is a 6° step forward, never a turn backwards.
* A `select` on a yes or no glides between its two numbers.
* A `pen` stroke that arrives after its tile was drawn, such as the one in an empty list's message, draws itself from nothing.
* `$index` and `$scene.*` never glide, so a scene doesn't animate its own marks when its tile is resized (see [Changing size](#changing-size)).
* A live sweeping hand keeps its CSS sweep; `move` only matters when its time is pinned, such as in Studio.
* Clips don't glide.
* Only `full` motion glides, because a glide is movement. Under reduced motion the old drawing fades into the new one over the move duration, unless the mark also changed within the last 1.5 s: then it snaps. Low power draws the new value at once. Switching either on mid-glide lands the mark on its value at once; so do control glides.
* A gliding mark holds one slot of the tile's 24-element budget until it lands. A hidden tile finishes on a timer.
* A tile requests one animation frame at a time for all of its glides, so they render together in one pass per frame.

In the examples:

* the Daily goals progress arcs glide;
* the Watch hands glide when pinned.

## Charts (HAK-254)

| Change | Full | Reduced | Off |
| --- | --- | --- | --- |
| A bar's value changes | Grows or shrinks with `scaleY` from its baseline (the edge that stayed put), move duration, ease-out. A new current bar grows from the baseline. | A grown bar fades its new height in over the old one, which holds beneath; a shrunk bar stays solid while its old height fades out beneath it. The part of the bar that stayed never dims. A new bar fades in. | Instant |
| A line or area changes | The new path is drawn at full opacity and the old one fades out beneath it, base duration. Paths never morph, because a morph would draw readings that were never reported. | Same | Instant |
| A line's axes move (a fitted y range, or a time window that slid) | The line moves with its axes, move duration, ease-in-out. The old and new paths are the same readings under a change of scale, so they travel together and only the old tail fades. Areas keep the plain fade, because moving one would lift its floor. | The new line is drawn in place; the old one fades | Instant |
| Legend or summary text changes | Fades in | Fades in | Instant |
| `reveal: true`, first appearance | One clip sweeps every line and area in from the left over `--hw-dur-reveal` (600 ms), ease-in-out, so all series reach each moment together. Ease-in-out keeps the sweep's speed even across the middle of the plot, where ease-out would rush the early readings. Its end dot and now dot fade in as the sweep ends. | Fades in | Instant |

* A reveal waits, with the lines unseen, until the first readings are in and about a third of the chart is on screen, so a page drawn beside the current one still plays it when swiped to. Low power never waits.
* A reveal plays once per mount and never on a data update. It survives the relayouts that follow mounting, such as fonts loading.
* A resize redraws without motion. Bars that only shifted along a sliding window don't animate; only bars whose value changed do.
* Updates inside the 1.5 s quiet gap snap, as with icons and text.
* A chart in motion holds one slot of the tile's 24-element budget.
* Legend text is SVG, so it fades rather than rolling its digits.

## Changing size

A host that lets someone resize a tile, such as Studio's editor or Haku's website, wraps it in `WidgetResize` from `@haku/renderer-react/widgets`. A display never does this: its tiles only change size with a new page.

```tsx
const frame = useRef<HTMLDivElement>(null)
<div style={{ position: 'relative', width, height }}>
  <WidgetResize footprint="4x2" follow={frame}>
    <WidgetPreview manifest={manifest} footprint="4x2" env={{ width, height }} />
  </WidgetResize>
  <div ref={frame} style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' }}>selection ring, handle</div>
</div>
```

Give the new size to `footprint`, the box and the widget in the same render. Only a change of `footprint` glides; a change of zoom or grid is instant.

| Full | Reduced motion (the browser's setting) |
| --- | --- |
| The surface springs from the old box to the new one, corners included. The old layout stretches with it and blurs away, and the new one comes into focus. `follow` keeps to the box. | The box changes at once and the layouts crossfade |

* It takes `--hw-dur-resize` (520 ms), copied as `resizeDuration`. The display's Low power setting doesn't turn it off: the motion belongs to the editor, not to the display it draws.
* The tile takes its new size at once and waits, hidden, under copies of its surface and layouts, so nothing is laid out or fitted again on the way. The new layout's copy follows the tile, so a chart that draws late is in it.
* While it glides, the wrapper (`.hw-resize`) carries `data-gliding`, and `resizeTransition()` gives the glide's time and curve as CSS, for anything else a host moves along with it.
* A resize part way through carries on from the box as drawn.
* The old surface dissolves into the new one over the glide: its paint and whatever fills the tile (a control's face, artwork, a backdrop). Artwork and backdrops blur away and come into focus with the layouts on them.
* `packages/renderer-react/visual/widget-resize.mjs` checks this. `RESIZE_SHOTS=dir` saves pictures of twelve built-in widgets part way through.

## Edge cases and recordings (HAK-256)

`packages/renderer-react/visual/widget-motion-edges.mjs`, run by `dev/widgets/verify.mjs`, mounts tiles through the display's shared document clocks on a faked page clock and checks doc 07's edge cases:

* **Midnight:** the date turns over at the household's midnight, sweeping hands stay on the wall clock, and a second-hand face renders once a minute, not once a second.
* **Time zone change:** hands and dates follow the new zone at once, and the next date change comes at the new zone's midnight.
* **Sleep and wake:** a hidden display does no clock work; on waking, hands land on the wall clock without drift, the date moves on, and a playing track's position counts the time asleep but never passes the track's end.
* **Stale playback:** while a player's input is stale or unavailable, its position counts only to the moment its report was last confirmed (the resource's `asOf`), then holds; a fresh report puts it back on the player's own position.
* **Media artwork:** a 3×3 or larger Media tile's artwork surface fades the next song's artwork in over the last, as an image node does (fade only under reduced motion, instant under low power).
* **Low power or reduced motion during a transition:** running rolls, swaps and fades end at once with nothing left half drawn, a gliding mark lands on its value, and the tile's budget is whole again when motion returns.

`packages/renderer-react/visual/widget-motion-record.mjs [out-dir] [scene ...]` records each motion in this catalogue 4× slower, at full motion, reduced motion and low power side by side, for review against the rules above. It steps the page clock frame by frame and holds every CSS animation at the same time, so a recording doesn't depend on how fast the machine captures. It writes one MP4 per scene and `all.mp4`, and needs ffmpeg.

Agenda rows don't animate yet: doc 28's list presence entry (rows fade and rise in, 40 ms stagger) isn't built.

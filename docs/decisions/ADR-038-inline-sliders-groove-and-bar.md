# ADR-038 · Inline sliders: groove and bar

**Status** · Accepted by the project owner on 5 December 2026. Amends [ADR-032](ADR-032-surface-controls-and-widget-finish.md), which covered sliders that are the whole tile, for sliders and progress bars inside a tile; it also amends the touch-target rule there for glyph buttons. Design reference: Haku DS, boards "Slider study", "Slider study · vertical" and "Catalog · Media" on "Widget catalog v2 - use this". Work: [HAK-157](https://linear.app/haku-displays/issue/HAK-157). For widget format 3, slider appearances become compositions by [ADR-042](ADR-042-widget-sdk-v3.md).

## Context

ADR-032 made a slider that is a layout's root a surface control: the tile is the track, a drag anywhere moves the value relative to where it started, and the level is a key-colour edge. A slider inside a tile, such as Media's volume, was still a native range input with a thin thumb, no vertical form and its own gesture code. Progress was a 3 px line that could only be read. The Media catalog in Haku DS draws both differently: a recessed groove for the volume, a thin bar for progress that you can drag to seek, and vertical versions for fans, washers and speaker columns.

Inline ranges also have to fit rows that sit closer together than their 44 px targets. The catalog places the transport glyphs 40 px above the volume, and a 4×4 header glyph 16 px from the tile's top.

## Decision

### Two styles, in the content colour

A nested `slider` takes `presentation: "groove"` or `"bar"`; `"track"`, the older name, stays an alias for `groove`.

- **Groove**, for values you set: a 14 px recessed groove with a secondary fill up to the level and a 2 px edge line. While held it grows to 18 px and shows the value beside the edge, on the near side once the level passes 75%.
- **Bar**, for values you mostly read: a 4 px capsule with no knob that grows to 10 px while held. `progress` always draws as a bar.

Levels draw in the content colour (`--hd2-range-level-color`, the primary text colour by default), never the key colour, which stays for what is lit (ADR-032). A range that swells while held keeps its resting footprint, so nothing around it moves.

### One gesture: absolute inside a tile, relative on a surface

Inline and surface sliders share one gesture hook. An inline range is absolute: a tap sets the value at that point and a drag follows the finger, the track's length covering the range. A surface slider stays relative, as ADR-032 decided. Both send once on release (lights also every half second while dragging), hold the released value until the device reports it, and step with the keys: arrows by one step, Page Up and Page Down by ten, Home and End to the ends.

### Targets keep 44 px but take only their visible height

A range keeps a 44 px hit band across its track. In the layout a horizontal inline slider takes 16 px, its glyphs' size, and a glyph-only button takes its glyph's 24 px; the 44 px target reaches past the row. This applies to every widget. Rows that hold targets sit at least 44 px apart, centre to centre, so targets never overlap. A row made only of targets that fills the tile keeps its full height.

### Glyphs and vertical ranges

An inline slider can take `icons: { low, high }`, drawn at the ends of the track and outside its hit band, so a drag maps over the track alone. A surface slider draws its content instead and takes no icons.

An inline slider or a `progress` can set `axis: "vertical"`. It fills from the bottom, takes the height its column gives it (never less than two cells), and its hit band reaches into the tile's padding so the lane sits 20 px from the tile edge. A vertical groove shows its value in place of the high glyph while held.

### Seek on media.playback.v1

`media.playback.v1` gains a `seek` action, `{ position }` in seconds from 0 to 604800, and an optional `supports.seek`. A `progress` with `input`, `seek` and `seekable` (normally bound to `supports.seek`) becomes a slider on the same gesture: the elapsed label shows the time under the finger, release sends one `seek`, and the bar holds that position until the player reports it. The server confirms a seek when the reported position, projected forward from `positionAt` while playing, is within 2 s of the target. Home Assistant maps it to `media_player.media_seek` (feature bit 2).

Media seeks only where it shows the times (4×4, 6×3, 4×6). The 2×2 and 4×2 keep a read-only bar: they have no time to show where a drag lands and no room for a hit band beside their transport.

## Alternatives

- **Restyle the native range input.** It has no vertical form that works across engines, keeps a thumb the boards don't draw, and would have kept a second gesture path.
- **Key-colour levels inside tiles.** The key colour already means lit or on; a volume level in it reads as a lit control.
- **Relative drag inline.** On a short track the value should be where the finger is; relative drag suits whole-tile surfaces, where any start point must work.
- **Seek continuously while dragging.** Players lag and some rate-limit; one seek on release, with the time shown under the finger, is enough.
- **Layout boxes as tall as their targets.** Rows then sit 20 px or more further apart than the boards, and a header glyph can't line up with the tile's inset.
- **Smaller targets.** Below 44 px misses the floor ADR-032 set for touch.

## Consequences

- The built-in Media widget moves to 4.3.0 (migration 0066): groove volume with its glyphs, seekable progress where it shows times, and catalog spacing.
- The target rule changes the layout of every published package with glyph-only buttons or inline sliders on its next render. Measured on the templates, home and custom boards, only Media tiles moved.
- `presentation: "track"` keeps validating; new packages use `groove`.
- `progress` gains `input`, `seek`, `seekable` and `axis`; `slider` gains `icons`. The validator checks seek like a slider's action, and rejects icons on a surface slider and seek on a progress inside a surface's content.
- There is no placement rule for vertical ranges beyond the two-cell minimum, as for `bar` today.
- Implemented in HAK-158 to HAK-162. The SDK reference is [presentation](../sdk/presentation.md).

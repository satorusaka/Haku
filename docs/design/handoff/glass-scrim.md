# Glass scrim rules

**Status:** Proposed, 24 November 2026. Validate the thresholds and steps on the reference display. Applies to the Glass surface mode in the shared renderer and to Studio's preview of it. Backgrounds remain a separate capability under [ADR-005](../../decisions/ADR-005-backgrounds.md); this is the readability policy that [backgrounds and themes](../../architecture/visual-system.md) leaves open.

## Goal

Text on a Glass tile stays readable over any background: a solid colour, a gradient, a static photo, or a slideshow. Readout wells are opaque (`Display/Well`), so key values always pass. These rules cover everything else on the tile: labels, captions, status tags, LED sockets and keycap labels.

## Layers, bottom to top

1. Background (image, slideshow frame, gradient or colour).
2. **Scrim:** a per-tile rectangle with the tile's radius, filled with `Display/Scrim` colour at the opacity chosen below. It sits directly under the tile and never covers the gaps, so the background stays visible between tiles.
3. Glass tile: `Display/Glass` fill with a 24 px background blur and the chassis edge.
4. Tile content.

## Choosing the scrim opacity

Compute per tile, whenever the background image, the layout, the theme or the tile's surface changes. For a slideshow, compute when each frame has decoded, before it's shown.

1. **Sample.** Downscale the background region behind the tile (with the blur radius added on every side) to about 16 × 16 px. Take the relative luminance of each sample and use the worst case for the theme: the 90th percentile in dark Glass (light text), the 10th percentile in light Glass (dark text).
2. **Composite.** Blend `Display/Glass` over that worst-case colour to get the effective tile colour.
3. **Check.** Measure contrast between the tile's label colour (`Display/Label`) and the effective colour. Target 4.5:1. Status-tag text and keycap labels use the same check; the LED dot and tag colour bar need 3:1.
4. **Step up.** If the check fails, add the scrim and re-check, in steps of scrim opacity: **0 → 40% → 60% → 80%**, using the theme's scrim colour (black in dark, white in light). Use the first step that passes.
5. **Fallback.** If 80% still fails, render that tile as an opaque Hardware tile for this background. Never shrink, recolour or hide text to pass.

Solid colours and gradients can be checked once, from their stops, without sampling.

## Behaviour

- **Stable.** Recompute only on the events above, never per animation frame. Small differences between frames of a slideshow shouldn't make tiles flicker: only change step when the result differs for two consecutive images, or when it would otherwise fail.
- **Transitions.** Animate opacity changes over 280 ms, alongside the background crossfade. With reduced motion, change instantly.
- **Offline.** Cache the computed step with the cached page, so an offline reload looks the same.
- **Performance.** If the display can't run backdrop blur smoothly, drop the blur and treat the tile as the 80% step. Validate on the reference kiosk.

## Studio

- The editor preview and page thumbnails use the same computation, so what Studio shows matches the display.
- When a tile reaches the Hardware fallback on the current background, Review & publish shows a non-blocking note naming the page and widget ("Weather on 02 Today switches to a solid tile over this photo"). For a slideshow, check the images that are available and say so if some couldn't be checked.
- There's no per-tile manual override in v1.

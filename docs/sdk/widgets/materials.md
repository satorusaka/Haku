# Widget SDK · Material and surface behaviour

**Development renderer** · [UI contract L2](README.md#layout-and-environment), [ADR-032](../../decisions/ADR-032-surface-controls-and-widget-finish.md). The host resolves the appearance for Studio and Display. Widget authors select a declared accent and visual content through the public SDK. They have no CSS or arbitrary filter channel.

## Host inputs

| Input | Rendering rule | Check |
| --- | --- | --- |
| Theme | Solid dark is top-lit graphite. Light uses satin grey with a white highlight. The rim is a masked real border on a passive pseudo-element. The fallback uses an unmasked translucent border. | Switch themes without changing measured content bounds. The overlay cannot take pointer input. |
| Surface | Optional glass uses smoked or frosted backing with backdrop blur. Unsupported blur uses a denser scrim. | Place over a busy backdrop, compare both themes, then disable blur. |
| Accent | In full colour, resolve the palette's light or dark accent. In tinted appearance replace an accent marked `tinted: "key"` with the display key. A subtle wash follows the resolved colour. | Switch to a second key, then return to full colour. The brand palette must be unchanged. Labels, focus and status remain readable independently of colour. |
| Shape | Standard radius is 16 CSS pixels at reference zoom. Apply the host corner scale, zoom and a 1.75 boost where CSS squircle rendering is supported. The inner radius subtracts the actual inset after scaling with a scaled 4-pixel floor. | Expect 28 pixels at 100% or 21 at 75% with squircle support, 16 or 12 otherwise. Rims copy shape and radius. |
| State | A checked switch has a lit gradient and dark ink. A range uses a translucent level area and bright edge. Host controls retain focus rings, accessible semantics and disabled outlines. | Compare a switch and a range under renamed widget keys, in both themes. |
| Power | Host low power, reduced motion or the browser's reduced motion preference removes backdrop filtering, glow and secondary shadow. Glass resolves to a dense scrim. | Check unchanged dimensions, corner geometry and input access after a mode change. |

## Verification

Run `node packages/renderer-react/visual/widget-materials.mjs` with Chrome and the workspace Playwright dependency. This checks computed CSS on isolated markup without connecting to a running installation. Run the [paired hosts](../../../dev/widgets/README.md) for actual package evidence. Computed CSS checks do not establish kiosk performance or visual approval.

Every layout that declares `shape: 'capsule'` takes the continuous capsule from ADR-032 (the shared `renderer-react/src/capsule.ts`, one copy for every host): the tile is clipped to the fitted path, the rim is a ring of the same path, and a `.hw-capsule-shadow` pill just before the tile carries its shadow and lit glow. A 1×1 stays a CSS circle, and a bare tile is not clipped. `visual/widget-capsules.mjs` checks this at 75% and 100% in dark, light, tinted and glass (`CAPSULE_SHOTS=dir` saves the board). Bare tiles (`data-bare`, doc 31 §3) drop the fill, rim, blur and shadow and give text a halo in the page's tone. Custom image surfaces are outside this initial material check. Report text contrast issues against the actual backdrop and authored colours before approving an appearance.

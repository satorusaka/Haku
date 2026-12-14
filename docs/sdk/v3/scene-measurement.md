# Scene cost and kiosk measurement

Status: development lab ([HAK-225](https://linear.app/haku-displays/issue/HAK-225)). The numbers here are recorded, not enforced. Production thresholds come from [HAK-106](https://linear.app/haku-displays/issue/HAK-106) once they are calibrated on kiosk hardware with this checklist.

## What the lab records

- **Declared cost per scene and in total.** Measurement evidence for a revision now carries `graphics.scenes`: each scene the placed footprint can show, with its JSON pointer and its declared cost (`expandedMarks`, `expandedSegments`, `expressionSteps`, `expandedTransforms`, `expandedClipUses`, `definitions`). It also carries `graphics.total`, the sum across scenes. The cost is counted the way validation charges it, so a size-derived repeat costs its literal `max`, not what one tile happens to draw. Use `measureSceneCost` and `scenesIn` from `@haku/contracts/v3`.
- **What each target drew.** `graphics.rendered.scenes` lists, per measurement target, the SVG elements each scene actually drew. A fill scene draws nothing until its box is measured. `graphics.rendered.renderMs` is the synchronous React render time for all eight targets. Timing is outside the input digest because it changes from run to run.
- **Stress scenes.** `packages/renderer-react/visual/v3-scene-stress.mjs` renders five reproducible scenes at the edges of the development envelope: 400 rotated ticks, a 30 × 39 grid, a 400-command path, a fill scene with a 400-slat expression repeat, and three full 16-stop gradients shared by 32 marks. It records declared marks, drawn elements and the median of five renders in `examples/widget-v3/dist/evidence/scene-stress.json`. It asserts only a two-second hang guard.
- **Hostile scenes.** The same proof mounts scenes that skipped validation next to a healthy tile: a 400 × 400 × 400 repeat cube, a repeat of 10⁹, 1,000 nested groups, wrongly typed values and unknown marks. Each must fail its own tile (`RENDER_FAILED`) within three seconds, leave its neighbour intact, raise no page error, and write no `NaN` or `Infinity` into the SVG. Well-typed but out-of-domain marks (negative radius, a 10⁹° sweep, a coordinate of 10³⁰⁰) must drop out one by one while the valid marks still draw.

The renderer now judges a scene's declared cost before drawing it (`sceneWithinBudget`). An artifact that skipped validation therefore cannot expand without bound. A scene that cannot be judged fails closed.

## Kiosk checklist

Run this on each target kiosk (the lowest-spec device first) before setting the HAK-106 budgets. Record the device model, OS, browser version, display resolution and device pixel ratio with every run.

1. **Prepare.** Build the release Display bundle. Turn off developer tools and extensions. Plug the device into mains power and let it idle for five minutes. Set brightness and power settings to the shipped defaults. Note the low-power and reduced-motion settings in use.
2. **Baseline.** Load a display with only text widgets. Record frame time (p50, p95, worst) over 60 seconds with the browser's performance tracing, plus the JS heap size and the DOM node count.
3. **Stress scenes, one at a time.** Place each stress scene from the proof on a 4×4 tile at 100% and 75% zoom, in dark and light themes. For each, record:
   - first render to first paint, in ms;
   - re-render after a report change (for example, change the Blind position), in ms;
   - frame time p95 while idle with a minute clock, and during a 2-second drag on the Blind;
   - SVG element count, which should match the lab's `elements`.
4. **A full display.** Fill the largest supported display with the reference widgets, including two Blinds, the Watch and Daily goals. Record the same frame times and memory, then leave it running for an hour and record memory again to catch leaks.
5. **Hostile scenes.** Load each hostile scene beside a healthy tile. Confirm that the tile shows as unavailable within one second, that the other tiles keep updating, and that the page stays responsive to touch.
6. **Low power and night.** Repeat step 3 for the Watch and the Blind with low power on and with night dimming on.
7. **Report.** Add the numbers, with the device details and the lab's `scene-stress.json` for the same commit, to HAK-106. Propose per-dimension budgets at the point where p95 frame time stays under 16.7 ms on the lowest-spec device, with headroom for a full display.

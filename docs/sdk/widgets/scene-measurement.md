# Scene cost and kiosk measurement

Status: development lab ([HAK-225](https://linear.app/haku-displays/issue/HAK-225)). The numbers here are recorded, not enforced. Production thresholds come from [HAK-106](https://linear.app/haku-displays/issue/HAK-106) once they are calibrated on kiosk hardware with this checklist.

## What the lab records

- **Declared cost per scene and in total.** Measurement evidence for a revision now carries `graphics.scenes`: each scene the placed footprint can show, with its JSON pointer and its declared cost (`expandedMarks`, `expandedSegments`, `expressionSteps`, `expandedTransforms`, `expandedClipUses`, `definitions`). It also carries `graphics.total`, the sum across scenes. The cost is counted the way validation charges it, so a size-derived repeat costs its literal `max`, not what one tile happens to draw. Use `measureSceneCost` and `scenesIn` from `@haku/contracts/widgets`.
- **What each target drew.** `graphics.rendered.scenes` lists, per measurement target, the SVG elements each scene actually drew. A fill scene draws nothing until its box is measured. `graphics.rendered.renderMs` is the synchronous React render time for all eight targets. Timing is outside the input digest because it changes from run to run.
- **Stress scenes.** `packages/renderer-react/visual/widget-scene-stress.mjs` renders five reproducible scenes at the edges of the development envelope: 400 rotated ticks, a 30 × 39 grid, a 400-command path, a fill scene with a 400-slat expression repeat, and three full 16-stop gradients shared by 32 marks. It records declared marks, drawn elements and the median of five renders in `examples/widgets/dist/evidence/scene-stress.json`. It asserts only a two-second hang guard.
- **Hostile scenes.** The same proof mounts scenes that skipped validation next to a healthy tile: a 400 × 400 × 400 repeat cube, a repeat of 10⁹, 1,000 nested groups, wrongly typed values and unknown marks. Each must fail its own tile (`RENDER_FAILED`) within three seconds, leave its neighbour intact, raise no page error, and write no `NaN` or `Infinity` into the SVG. Well-typed but out-of-domain marks (negative radius, a 10⁹° sweep, a coordinate of 10³⁰⁰) must drop out one by one while the valid marks still draw.

### Charts (HAK-232)

- **Declared chart cost.** `graphics.scenes` also lists each chart, marked `chart: true`, with the same six dimensions from `measureChartCost` and `chartsIn`. Each source is charged at its negotiated history `maxItems`, or at the list's schema bound otherwise. The host's own drawing is charged at its limits:
  - 48 unknown-time spans on a history time axis;
  - 50 lane and cutoff marks per state interval mark;
  - 16 ticks per axis (32 for a value axis, which also draws grid lines);
  - two marks per legend entry.

  The renderer never draws more than 16 ticks on an axis.
- **What each chart drew.** For every chart, `graphics.rendered.scenes` records SVG elements, non-path marks, placed labels and its state (`ok`, `stale`, `empty` or `unavailable`).
- **Worst-case charts.** The stress proof draws four charts from `worstCaseHistory`. Each report fills its kind's cap and uses 47 gaps, so coverage spans all 48 spans.
  - **Sample:** 400 readings with nulls, drawn as an area, line, points, a labelled threshold, both axes and a legend.
  - **Delta:** 168 hourly buckets with 47 resets.
  - **State:** 200 intervals with 47 unknown.
  - **Contributions:** the 371-day grid.

  Each chart must draw no more non-path marks than it declared, and no more path commands than its declared segments plus marks, with finite geometry. The proof records the counts and the median settled time (render, layout, text measurement and the drawing pass, two frames).
- **Hostile reports.** Each of these fails its own chart tile with a named reason while the healthy chart beside it keeps drawing:
  - an item over the kind cap (`HISTORY_CAP`);
  - more items than the widget negotiated (`HISTORY_CAP`), because the renderer draws only within the declared `maxItems`;
  - a reversed interval (`HISTORY_SPAN`);
  - a non-numeric value (`HISTORY_VALUE`);
  - a state report bound where samples were promised (`HISTORY_KIND`).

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
5. **Charts.** Place the five reference charts and the four worst-case charts on their tiles at 100% and 75%. Record first paint, re-render after a new report arrives and the SVG element count. Compare these with `scene-stress.json`.
6. **Hostile scenes.** Load each hostile scene beside a healthy tile. Confirm that the tile shows as unavailable within one second, that the other tiles keep updating, and that the page stays responsive to touch.
7. **Low power and night.** Repeat step 3 for the Watch and the Blind with low power on and with night dimming on.
8. **Report.** Add the numbers, with the device details and the lab's `scene-stress.json` for the same commit, to HAK-106. Propose per-dimension budgets at the point where p95 frame time stays under 16.7 ms on the lowest-spec device, with headroom for a full display.

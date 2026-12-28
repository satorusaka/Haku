# Build a widget with SDK

To write widgets for an extension of your own, start with [Make an extension](../../apps/docs/content/extend/make-an-extension.md) instead. These examples run from a Haku checkout. This folder is an independent TypeScript consumer. It imports only `haku-sdk/widgets`. No kiosk, paired browser or real provider is required. Run commands from the repository root.

## From Readout source to Display

1. Open [readout.ts](readout.ts). The sensor alias resolves fields of `sensor.number.v1`. Readout supports 1×1, 2×1 and 2×2. Its named sizes place the mono heading and icon above a compact baseline-aligned unit and a light-weight reading. Decimals uses the report's precision when set to −1 and accepts explicit 0–2 precision. The local reading helper expands at build time.
2. Type-check and build the example with the workspace tools.

   ```sh
   node_modules/.bin/tsc -p examples/widgets
   node dev/widgets/widget-cli.ts build examples/widgets/readout.ts --out examples/widgets/dist/readout.json
   node dev/widgets/widget-cli.ts check examples/widgets/dist/readout.json
   ```

   The CLI executes trusted local TypeScript at build time and writes canonical JSON with `.sha256` and `.map.json` sidecars. Compare the package with [the expected JSON](../../packages/sdk/test/readout.json). `build` then checks the widget's fit at every size, zoom and orientation in a headless Chromium and prints any findings on stderr as `{"fit": [...]}`. They are warnings: Haku never refuses a widget for its fit when it is published ([production](../../docs/sdk/widgets/production.md#fit-is-checked-at-build-time)).
3. Follow the [lab prerequisites](../../dev/widgets/README.md). Run `node dev/widgets/server.mjs` and `node dev/widgets/clients.mjs` in separate terminals. Open [Studio](http://127.0.0.1:46331/studio/) in a new profile. Import only `examples/widgets/dist/readout.json`. Choose **Room temperature**, **2 × 1**, label **Hall** and one decimal. Preview should show Hall and 22.8 °C. Switch to Freezing to verify zero. Restore Room temperature.
4. Choose **Publish to development**, then **Open Display**. Reload Display. Check the same text and dimensions. The lab has one active placement. A new server starts empty. Stop both commands with Ctrl-C.
5. To exercise diagnostics, change the first value reference in a JSON copy to `sensor.wrong`. Run the check command on that copy or import it in Studio. Follow FIELD_MISSING at `/layouts/0/root/value` and restore `sensor.value`. For an intentional package change increment the release or use a new namespaced key. The same identity cannot be overwritten.

## Previews

Each example ends with `preview(widget, sample)`: made-up reports for its inputs and friendly setting values, shown at 10:09:30 on 12 December 2026 in Singapore ([samples.ts](samples.ts) holds the shared history and calendar data). The lab catalog, the catalog board and `node packages/sdk/src/cli/main.ts preview examples/widgets/readout.ts` draw the widget from it (HAK-279), and the display redacts it into the loading skeleton (HAK-282). A widget without one still builds; the CLI prints a `PREVIEW_MISSING` hint and the host draws a sample generated from the report schema. See P8 in the [widget SDK README](../../docs/sdk/widgets/README.md). The development lab serves the same history and calendar data as simulated devices.

## Milestone 1 examples

Run `node dev/widgets/build-examples.mjs` to compile the examples and write `dist/registry.json`. Include `--registry examples/widgets/dist/registry.json` when checking Panel, Deadlines or Storage, which use synthetic extension capabilities. Import the compiled widget package in Studio. Any source change requires rebuilding and importing a new package release.

- [Readout](readout.ts) demonstrates compact units and precision with zero, negative and unavailable sensor values.
- [Last heard](last-heard.ts) reads the optional `$status` scope to add "Updated HH:MM" in its own caption style while the sensor is stale. The host fades every stale or unavailable tile anyway; see L8 in the [widget SDK README](../../docs/sdk/widgets/README.md). Try **Stale temperature**.
- [Light](light.ts) and [Panel](dimmer.ts) share a [semantic range and custom visual tree](dimmable.ts). Try **Desk light**, **Power only**, **Read only** and **Panel brightness** to see how the available actions change.
- [Up Next](calendar.ts) covers the Round 3 list at 2×2, 4×2, 4×4 and 4×6 from a month-ahead calendar range. It shares [measured rows and headings](upcoming.ts) with [Deadlines](tasks.ts). Compare **Calendar Round 3**, **Calendar long title** and **Incomplete coverage**. Exact remainder counts require the range to be covered and not truncated. See [fitted lists](../../docs/sdk/widgets/fitted-lists.md).
- [Climate](climate.ts) and [Storage](capacity.ts) share a [numeric adjustment](adjustment.ts) against two capabilities. Climate uses split steppers and mode chips in the large tile. Its More drawer holds power, target, mode, fan and swing. Try **At maximum** and **Missing target** to exercise limits and missing data.
- [Switch](switch.ts), [Icon switch](icon-switch.ts) and [Light](lamp.ts) ([switches.ts](switches.ts) holds the shared parts) are v2's switches and lamp: try **Coffee machine** (one plug), **Downstairs** (a group half on; hold it for its lights) and **Reading lamp** (lit at 3,000 K).
- [Slider](slider.ts) and [Warmth](warmth.ts) are v2's level and colour-temperature tiles (HAK-292): **Ceiling fan** at 64% and **Living room** at 3,000 K in the lab. The whole tile is the track; Warmth's range is painted warm to cool.
- [Stepper](stepper.ts) and [Button](button.ts) are v2's number and press tiles (HAK-293): **Target humidity** steps by 5 within 0–100%, and **Movie night** runs a scene.
- [Segmented Control](segmented-control.ts) is v2's Segmented Control on the `choice` control: the first five of **Fan speed**'s seven speeds at 4×1, named and drawn as the device says. Hold the tile for the drawer with all seven.
- [Media](media.ts) demonstrates a 4×2 composition with cover art or a fallback, three transport controls and a read-only elapsed progress bar. Open the More drawer for position, shuffle and repeat. At 75%, the cover gives up space to preserve the transport hit areas. Compare **Media playing**, **Media artwork**, **Media delayed timing** and **Media without seek**.

## Calendar examples

These follow the Calendar Round 3 board and read `calendar.range.v1`. See [Calendar views](../../docs/sdk/widgets/calendar.md).

- [Month](month.ts) is a compact month at 2×2 and a grid with lanes of [event chips](calendar-chip.ts) at 4×4 and 6×4. Its **Show** setting picks the previous, this or next month. Try **Busy month** for stacked multi-day lanes and "+N", and **Incomplete coverage** for unknown days.
- [Two Months](two-months.ts) shows this month and next at 4×2.
- [Up Next + Month](up-next-month.ts) puts a one-line agenda beside this month at 4×2, from one month range.
- [3 Days](three-days.ts) shows today and the next two days as columns of timed cards, with all-day events as chips.
- [Week](week.ts) shows the week containing today at 4×2 and 6×2, every event a chip in stable lanes.

## Graphics examples

- [Watch](watch.ts) uses sixty declarative ticks, host-derived hour and minute hands, and a localized digital caption in the approved 4×4 layout. See [Graphics authoring](../../docs/sdk/widgets/graphics.md) for the builder API and emitted JSON.
- [Dress](dress-clock.ts), [Rail](rail-clock.ts), [Drift](drift-clock.ts), [Duet](duet-clock.ts), [Ceramic](ceramic-clock.ts) and [Sweep](sweep-clock.ts) are analog clocks that share [rims, shadows and hands](analog.ts). Dress and Sweep use an angular gradient, for a sunray dial and for the trail behind the minute hand.
- [Blind](blind.ts) matches v2 at 2×2 and 2×4 from one declaration: the range is the whole tile, slats hang from the top at v2's pitch with a lit edge at the closed amount, the title and reading sit over the drawing, and the target is dashed after release and solid under the finger. Stop is the range's corner chip while the cover travels, and stopping clears the target.
- [Daily goals](activity.ts) draws three concentric goal rings from arcs at 2×2, with readings beside them at 4×2. Each ring closes at a goal set in the widget's settings. Its fixtures are **Steps today**, **Active minutes** and **Water**.

## Chart examples

These five draw bounded history (see [Charts](../../docs/sdk/widgets/charts.md) and [History](../../docs/sdk/widgets/history.md)). Each binds a history resource in Studio; the window and item cap come from the input's history declaration.

- [Temperature trend](trend.ts) fills six hours of readings with a 24 °C threshold: a sparkline at 2×2 and measured axes at 4×2. Bind **Living room** to see the 40-minute outage hatched, or **Living room (stale)** and **Living room (no readings)** for the other cases.
- [Inside and outside](compare.ts) shares one time axis and one value domain between two inputs, with a latest-value legend. Bind **Living room** and **Outside**; outside history stops an hour early.
- [Energy today](energy.ts) draws 24 hourly buckets at their real edges. The bucket across a meter reset is unknown, and only the current partial hour takes the accent.
- [Door activity](door.ts) is a 4×1 state lane: known time is the lane, unknown time is hatched, openings are the accent, and the ongoing one ends at the report's cutoff.
- [Indoor glance](glance.ts) composes a chart with text at 2×2: the latest reading large, the trend edge to edge below it, and the low and high as corner overlays. The three numbers come from the history input's host summary (`room.summary.latest`, `.min`, `.max`), so they always match what the chart draws.
- [Contributions](contributions.ts) colours a year of days as square cells in 53 Sunday-first weeks, from the synthetic `demo.contributions.v1` capability. Include `--registry examples/widgets/dist/registry.json` when checking it.

## Controls and layout

```ts
import { input, stepper, text, value } from 'haku-sdk/widgets'

const room = input('zone', 'climate.control.v1')
const adjust = stepper(room.field('target'), room.action('setTarget'), {
  label: 'Target', arg: 'target',
  domain: { min: room.field('min'), max: room.field('max'), step: room.field('step') },
  decrement: text('−'), increment: text('+'),
  style: state => value(state.value, { unit: room.field('unit'), fallback: '—' }),
})
```

For a list stepper use `domain: { choices: room.field('modes') }` with the current mode and registered mode action. Use `controls: 'leading'` or `'trailing'` to place split stepper buttons beside the readout. The separate boolean button takes an explicit `sendValue`. Use a toggle for inversion. The host owns pointer capture, repeat, keyboard activation, permissions and the accessible control name. Release delivery commits the last held draft. A cancelled gesture drops the unsent draft. Only the synthetic adapter changes a report. No style tree can contain another action. Put secondary settings in the widget's `drawer` (`drawer`, `section` and the `choiceRow`, `pairRow`, `toggleRow`, `stepperRow`, `levelRow` and `togglesRow` helpers) and place `more()` where its button goes. The host draws the drawer ([ADR-039](../../docs/decisions/ADR-039-more-drawer-system-drawn-rows.md#widget-host-drawn-drawer-16-december-2026)); holding the tile for 500 ms opens it from any layout.

Use `grid` with one-based `cell` coordinates, fixed, intrinsic or flexible tracks. Modifiers in `modify` wrap from first to last. For example, `modify(label('Room'), frame({width:80,height:20}), padding(6), background('surface'))` paints 92 × 32 reference units. Moving the background before padding paints 80 × 20. A variant supports one ordered alternatives group. Optional then preferred removal is bounded. The retry guard is a development safety bound without kiosk calibration.

## Complications

[Sunset](sunset.ts) and [Outside temperature](outside-temperature.ts) (`inline`) and [Date](date.ts) (`text`) are complications, as are the 24 in [complications](complications): packages with `kind: 'complication'`, one shape and its content instead of layouts. Full Page faces show them in slots, two to four on each built-in page except Weather 3 and Now playing, drawn by [`complicationRow`, `complicationColumn` and `complicationDials`](complication-line.ts). Import either JSON in the lab Studio to see what a face would receive at the fixture clock (Sunset reads the lab household's `$sun`), its short and spoken forms, and the worst case that slots are measured with. See [Package kinds and complications](../../docs/sdk/widgets/complications.md).

## Verify the examples

With the manual lab stopped, run `node dev/widgets/verify.mjs` for the clean consumer build, browser journey and visual checks. Inspect paired screenshots and `dist/evidence/results.json` for digests, dimensions, fit decisions and simulated intents. The offline journey exercises an unreachable API while the development shell remains available in the same tab.

[Verification prerequisites and evidence](../../dev/widgets/README.md#milestone-1-verification) · [Materials](../../docs/sdk/widgets/materials.md)

// Builds the built-in widgets the server seeds when it starts (HAK-295) into
// apps/server/src/v1/modules/widgets/builtins.json. Run it after changing a built-in's source, and commit the result.
// Each built-in's release carries a digest of its content, so a changed widget is a new release, never a rewrite.
// It then checks every built-in's fit (packages/sdk/src/widgets/fit): a finding that isn't in dev/widgets/fit-baseline.json fails
// the build, and CI runs the same check (apps/server/test/widget-builtins.test.mjs). A household's publish never checks fit.
// `--accept-fit` writes the current findings as the new baseline; only do that for findings you've looked at.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { canonicalJson, validateManifest } from '@haku/contracts/widgets'

const root = fileURLToPath(new URL('../../', import.meta.url))
export const builtinsFile = root + 'apps/server/src/v1/modules/widgets/builtins.json'

/** Built-in key and the SDK source that builds it. Sources default-export the widget, as the SDK CLI expects. */
export const builtinSources = {
  'haku.readout': 'examples/widgets/readout.ts',
  'haku.status': 'examples/widgets/status.ts',
  'haku.text': 'examples/widgets/text.ts',
  'haku.light': 'examples/widgets/light.ts',
  'haku.climate': 'examples/widgets/climate.ts',
  'haku.blind': 'examples/widgets/blind.ts',
  'haku.cover': 'examples/widgets/cover.ts',
  'haku.garage': 'examples/widgets/garage.ts',
  'haku.media': 'examples/widgets/media.ts',
  'haku.weather': 'examples/widgets/weather.ts',
  'haku.weather-today': 'examples/widgets/weather-today.ts',
  'haku.hourly': 'examples/widgets/hourly.ts',
  'haku.daily': 'examples/widgets/daily.ts',
  'haku.forecast': 'examples/widgets/forecast.ts',
  'haku.switch': 'examples/widgets/switch.ts',
  'haku.icon-switch': 'examples/widgets/icon-switch.ts',
  'haku.lamp': 'examples/widgets/lamp.ts',
  'haku.fan': 'examples/widgets/fan.ts',
  'haku.slider': 'examples/widgets/slider.ts',
  'haku.warmth': 'examples/widgets/warmth.ts',
  'haku.stepper': 'examples/widgets/stepper.ts',
  'haku.button': 'examples/widgets/button.ts',
  'haku.segmented-control': 'examples/widgets/segmented-control.ts',
  'haku.up-next': 'examples/widgets/calendar.ts',
  'haku.up-next-month': 'examples/widgets/up-next-month.ts',
  'haku.month': 'examples/widgets/month.ts',
  'haku.two-months': 'examples/widgets/two-months.ts',
  'haku.week': 'examples/widgets/week.ts',
  'haku.three-days': 'examples/widgets/three-days.ts',
  'haku.stacked': 'examples/widgets/stacked.ts',
  'haku.words': 'examples/widgets/words.ts',
  'haku.day-dial': 'examples/widgets/day-dial.ts',
  'haku.big-date': 'examples/widgets/big-date.ts',
  'haku.date-page': 'examples/widgets/date-page.ts',
  'haku.this-week': 'examples/widgets/this-week.ts',
  'haku.serif-date': 'examples/widgets/serif-date.ts',
  'haku.year': 'examples/widgets/year.ts',
  // Analog clocks (HAK-677).
  'haku.dress-clock': 'examples/widgets/dress-clock.ts',
  'haku.rail-clock': 'examples/widgets/rail-clock.ts',
  'haku.drift-clock': 'examples/widgets/drift-clock.ts',
  'haku.duet-clock': 'examples/widgets/duet-clock.ts',
  'haku.ceramic-clock': 'examples/widgets/ceramic-clock.ts',
  'haku.sweep-clock': 'examples/widgets/sweep-clock.ts',
  // Photos from a connection (HAK-548), and the Photo frame as its Full Page size.
  'haku.photos': 'examples/widgets/photos.ts',
  // Chart Widgets (P-HAK-18): number history, several histories, a day of a level against a limit, a change against
  // the previous period, today's on and off lanes and a week by hour.
  'haku.sensor-graph': 'examples/widgets/sensor-graph.ts',
  'haku.compare': 'examples/widgets/compare-lines.ts',
  'haku.needle-bars': 'examples/widgets/needle-bars.ts',
  'haku.delta-stat': 'examples/widgets/delta-stat.ts',
  'haku.timeline': 'examples/widgets/timeline.ts',
  'haku.heatmap': 'examples/widgets/heatmap.ts',
  // Chart Widgets (P-HAK-18, HAK-488): bars by data shape, for any meter or envelope history.
  'haku.usage-bars': 'examples/widgets/usage-bars.ts',
  'haku.track-bars': 'examples/widgets/track-bars.ts',
  'haku.range-bars': 'examples/widgets/range-bars.ts',
  // Chart widgets (P-HAK-18, HAK-490): one number on a gauge, and lists of numbers as parts, rows and columns.
  'haku.gauge': 'examples/widgets/gauge.ts',
  'haku.parts': 'examples/widgets/parts.ts',
  'haku.category-bars': 'examples/widgets/category-bars.ts',
  'haku.columns': 'examples/widgets/columns.ts',
  // To-do lists (HAK-737): from Home Assistant, or any extension that reports `tasks.list.v1`.
  'haku.to-do': 'examples/widgets/to-do.ts',
  'haku.shopping': 'examples/widgets/shopping.ts',
  'haku.to-do-page': 'examples/widgets/to-do-page.ts',
  // Haku about itself (HAK-607): is everything working, and what has an update. `haku.status` is the sensor widget.
  'haku.server-status': 'examples/widgets/haku-server-status.ts',
  'haku.integrations': 'examples/widgets/haku-integrations.ts',
  'haku.displays': 'examples/widgets/haku-displays.ts',
  'haku.updates': 'examples/widgets/haku-updates.ts',
  // Milestone 6 Full Page references (doc 29). They seed now so the catalog is complete; placing a Full Page widget
  // in production comes with the Full Page part of the cutover.
  'haku.weather-1': 'examples/widgets/weather-1.ts',
  'haku.weather-2': 'examples/widgets/weather-2.ts',
  'haku.weather-3': 'examples/widgets/weather-3.ts',
  'haku.now-playing': 'examples/widgets/now-playing.ts',
  // The day as a page, and the complications Haku ships to fill its places (HAK-692, HAK-693).
  'haku.agenda': 'examples/widgets/agenda.ts',
  'haku.day-timeline': 'examples/widgets/day-timeline.ts',
  'haku.programme': 'examples/widgets/programme.ts',
  'haku.outside-temperature': 'examples/widgets/outside-temperature.ts',
  'haku.sunset': 'examples/widgets/sunset.ts',
  // More complications (HAK-793), in the order of the picker: time, weather, calendars and to-dos, home, Haku.
  'haku.sunrise': 'examples/widgets/complications/sunrise.ts',
  'haku.daylight-left': 'examples/widgets/complications/daylight-left.ts',
  'haku.today': 'examples/widgets/complications/today.ts',
  'haku.week-number': 'examples/widgets/complications/week-number.ts',
  'haku.world-clock': 'examples/widgets/complications/world-clock.ts',
  'haku.feels-like': 'examples/widgets/complications/feels-like.ts',
  'haku.high-low': 'examples/widgets/complications/high-low.ts',
  'haku.next-rain': 'examples/widgets/complications/next-rain.ts',
  'haku.chance-of-rain': 'examples/widgets/complications/chance-of-rain.ts',
  'haku.humidity': 'examples/widgets/complications/humidity.ts',
  'haku.wind': 'examples/widgets/complications/wind.ts',
  'haku.uv-index': 'examples/widgets/complications/uv-index.ts',
  'haku.next-event': 'examples/widgets/complications/next-event.ts',
  'haku.events-left': 'examples/widgets/complications/events-left.ts',
  'haku.to-dos-left': 'examples/widgets/complications/to-dos-left.ts',
  'haku.next-to-do': 'examples/widgets/complications/next-to-do.ts',
  'haku.sensor-reading': 'examples/widgets/complications/sensor.ts',
  'haku.state-reading': 'examples/widgets/complications/state.ts',
  'haku.power-reading': 'examples/widgets/complications/power.ts',
  'haku.climate-reading': 'examples/widgets/complications/climate.ts',
  'haku.cover-reading': 'examples/widgets/complications/cover.ts',
  'haku.now-playing-reading': 'examples/widgets/complications/now-playing.ts',
  'haku.status-reading': 'examples/widgets/complications/haku-status.ts',
  'haku.updates-reading': 'examples/widgets/complications/haku-updates.ts',
}

export async function buildBuiltins() {
  const packages = []
  for (const [key, source] of Object.entries(builtinSources)) {
    const { default: widget } = await import(root + source)
    const [release] = widget.release.split('-')
    const manifest = { ...JSON.parse(JSON.stringify(widget)), key, release }
    const content = createHash('sha256').update(canonicalJson(manifest)).digest('hex').slice(0, 12)
    manifest.release = release + '-' + content
    // Built-ins use standard capabilities only, so they validate against the standard registry alone.
    const errors = validateManifest(manifest).filter(item => item.severity === 'error')
    if (errors.length) throw new Error(`${key} (${source}) is not a valid package: ${errors[0].code} at ${errors[0].path}`)
    packages.push(manifest)
  }
  return '[\n' + packages.map(item => JSON.stringify(item)).join(',\n') + '\n]\n'
}

export const builtinsCurrent = async () => readFileSync(builtinsFile, 'utf8') === await buildBuiltins()

export const fitBaselineFile = root + 'dev/widgets/fit-baseline.json'

/** One baseline line per finding, without the display shape and variant: those repeat the same layout problem. */
export const fitFindingId = finding => [finding.key, finding.footprint === 'page' ? 'page ' + finding.screen : finding.footprint,
  finding.orientation, finding.displayZoom + '%', finding.data, finding.path || '/'].join(' · ')

/**
 * Checks every built-in in `file` against the fit baseline. `fresh` are findings the baseline doesn't list (they fail),
 * `fixed` are baseline lines that no longer turn up (remove them with --accept-fit).
 */
export async function checkBuiltinsFit(file = builtinsFile) {
  const { checkFits, describeFinding } = await import('../../packages/sdk/src/widgets/fit/fit.ts')
  // A complication has no layouts of its own to measure.
  const findings = await checkFits(JSON.parse(readFileSync(file, 'utf8')).filter(item => item.kind === 'widget'))
  const baseline = new Set(existsSync(fitBaselineFile) ? JSON.parse(readFileSync(fitBaselineFile, 'utf8')) : [])
  const ids = new Set(findings.map(fitFindingId))
  const fresh = findings.filter(finding => !baseline.has(fitFindingId(finding)))
  return { findings, ids: [...ids].sort(), fresh, fixed: [...baseline].filter(id => !ids.has(id)), describe: describeFinding }
}

if (import.meta.main) {
  writeFileSync(builtinsFile, await buildBuiltins())
  const { ids, fresh, fixed, describe } = await checkBuiltinsFit()
  if (process.argv.includes('--accept-fit')) {
    writeFileSync(fitBaselineFile, JSON.stringify(ids, null, 2) + '\n')
    console.log(`Fit baseline: ${ids.length} known findings.`)
  } else {
    for (const finding of fresh.slice(0, 50)) console.error('Does not fit: ' + describe(finding))
    if (fixed.length) console.log(`${fixed.length} baseline findings no longer turn up. Run with --accept-fit to drop them.`)
    if (fresh.length) {
      console.error(`${fresh.length} new fit findings. Fix the layouts, or run with --accept-fit once you've looked at them.`)
      process.exitCode = 1
    }
  }
}

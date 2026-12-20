// Builds the v3 built-in widgets a format 3 server seeds when it starts (HAK-295) into
// apps/server/src/v1/modules/widgets/v3-builtins.json. Run it after changing a built-in's source, and commit the result.
// Each built-in's release carries a digest of its content, so a changed widget is a new release, never a rewrite.
// It then checks every built-in's fit (packages/sdk/src/v3/fit): a finding that isn't in dev/v3/fit-baseline.json fails
// the build, and CI runs the same check (apps/server/test/v3-builtins.test.mjs). A household's publish never checks fit.
// `--accept-fit` writes the current findings as the new baseline; only do that for findings you've looked at.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { canonicalJson, validateManifest } from '@haku/contracts/v3'

const root = fileURLToPath(new URL('../../', import.meta.url))
export const builtinsFile = root + 'apps/server/src/v1/modules/widgets/v3-builtins.json'

/** Built-in key and the SDK source that builds it. Sources default-export the widget, as the SDK CLI expects. */
export const builtinSources = {
  'haku.readout': 'examples/widget-v3/readout.ts',
  'haku.status': 'examples/widget-v3/status.ts',
  'haku.text': 'examples/widget-v3/text.ts',
  'haku.light': 'examples/widget-v3/light.ts',
  'haku.climate': 'examples/widget-v3/climate.ts',
  'haku.blind': 'examples/widget-v3/blind.ts',
  'haku.cover': 'examples/widget-v3/cover.ts',
  'haku.garage': 'examples/widget-v3/garage.ts',
  'haku.media': 'examples/widget-v3/media.ts',
  'haku.weather': 'examples/widget-v3/weather.ts',
  'haku.hourly': 'examples/widget-v3/hourly.ts',
  'haku.daily': 'examples/widget-v3/daily.ts',
  'haku.forecast': 'examples/widget-v3/forecast.ts',
  'haku.switch': 'examples/widget-v3/switch.ts',
  'haku.icon-switch': 'examples/widget-v3/icon-switch.ts',
  'haku.lamp': 'examples/widget-v3/lamp.ts',
  'haku.fan': 'examples/widget-v3/fan.ts',
  'haku.slider': 'examples/widget-v3/slider.ts',
  'haku.warmth': 'examples/widget-v3/warmth.ts',
  'haku.stepper': 'examples/widget-v3/stepper.ts',
  'haku.button': 'examples/widget-v3/button.ts',
  'haku.segmented-control': 'examples/widget-v3/segmented-control.ts',
  'haku.up-next': 'examples/widget-v3/calendar.ts',
  'haku.up-next-month': 'examples/widget-v3/up-next-month.ts',
  'haku.month': 'examples/widget-v3/month.ts',
  'haku.two-months': 'examples/widget-v3/two-months.ts',
  'haku.week': 'examples/widget-v3/week.ts',
  'haku.three-days': 'examples/widget-v3/three-days.ts',
  'haku.stacked': 'examples/widget-v3/stacked.ts',
  'haku.words': 'examples/widget-v3/words.ts',
  'haku.day-dial': 'examples/widget-v3/day-dial.ts',
  'haku.big-date': 'examples/widget-v3/big-date.ts',
  'haku.date-page': 'examples/widget-v3/date-page.ts',
  'haku.this-week': 'examples/widget-v3/this-week.ts',
  'haku.serif-date': 'examples/widget-v3/serif-date.ts',
  'haku.year': 'examples/widget-v3/year.ts',
  // Chart Widgets (P-HAK-18): number history, several histories, a day of a level against a limit, a change against
  // the previous period, today's on and off lanes and a week by hour.
  'haku.sensor-graph': 'examples/widget-v3/sensor-graph.ts',
  'haku.compare': 'examples/widget-v3/compare-lines.ts',
  'haku.needle-bars': 'examples/widget-v3/needle-bars.ts',
  'haku.delta-stat': 'examples/widget-v3/delta-stat.ts',
  'haku.timeline': 'examples/widget-v3/timeline.ts',
  'haku.heatmap': 'examples/widget-v3/heatmap.ts',
  // Chart Widgets (P-HAK-18, HAK-488): bars by data shape, for any meter or envelope history.
  'haku.usage-bars': 'examples/widget-v3/usage-bars.ts',
  'haku.track-bars': 'examples/widget-v3/track-bars.ts',
  'haku.range-bars': 'examples/widget-v3/range-bars.ts',
  // Chart widgets (P-HAK-18, HAK-490): one number on a gauge, and lists of numbers as parts, rows and columns.
  'haku.gauge': 'examples/widget-v3/gauge.ts',
  'haku.parts': 'examples/widget-v3/parts.ts',
  'haku.category-bars': 'examples/widget-v3/category-bars.ts',
  'haku.columns': 'examples/widget-v3/columns.ts',
  // Milestone 6 Full Page references (doc 29). They seed now so the catalog is complete; placing a Full Page widget
  // in production comes with the Full Page part of the cutover.
  'haku.weather-1': 'examples/widget-v3/weather-1.ts',
  'haku.weather-2': 'examples/widget-v3/weather-2.ts',
  'haku.weather-3': 'examples/widget-v3/weather-3.ts',
  'haku.now-playing': 'examples/widget-v3/now-playing.ts',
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
    if (errors.length) throw new Error(`${key} (${source}) is not a valid v3 package: ${errors[0].code} at ${errors[0].path}`)
    packages.push(manifest)
  }
  return '[\n' + packages.map(item => JSON.stringify(item)).join(',\n') + '\n]\n'
}

export const builtinsCurrent = async () => readFileSync(builtinsFile, 'utf8') === await buildBuiltins()

export const fitBaselineFile = root + 'dev/v3/fit-baseline.json'

/** One baseline line per finding, without the display shape and variant: those repeat the same layout problem. */
export const fitFindingId = finding => [finding.key, finding.footprint === 'page' ? 'page ' + finding.screen : finding.footprint,
  finding.orientation, finding.displayZoom + '%', finding.data, finding.path || '/'].join(' · ')

/**
 * Checks every built-in in `file` against the fit baseline. `fresh` are findings the baseline doesn't list (they fail),
 * `fixed` are baseline lines that no longer turn up (remove them with --accept-fit).
 */
export async function checkBuiltinsFit(file = builtinsFile) {
  const { startFitChecker, describeFinding } = await import('../../packages/sdk/src/v3/fit/fit.ts')
  const checker = await startFitChecker()
  const findings = []
  try {
    for (const manifest of JSON.parse(readFileSync(file, 'utf8'))) findings.push(...await checker.check(manifest))
  } finally { await checker.close() }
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

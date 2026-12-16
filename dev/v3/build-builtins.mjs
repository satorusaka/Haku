// Builds the v3 built-in widgets a format 3 server seeds when it starts (HAK-295) into
// apps/server/src/v1/modules/widgets/v3-builtins.json. Run it after changing a built-in's source, and commit the result.
// Each built-in's release carries a digest of its content, so a changed widget is a new release, never a rewrite.
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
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
  // Milestone 6 Full Page references (doc 29). They seed now so the catalog is complete; placing a Full Page widget
  // in production comes with the Full Page part of the cutover.
  'haku.weather-station': 'examples/widget-v3/weather-station.ts',
  'haku.typography-clock': 'examples/widget-v3/typography-clock.ts',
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

if (import.meta.main) writeFileSync(builtinsFile, await buildBuiltins())

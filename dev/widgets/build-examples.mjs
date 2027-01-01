// Build the same standalone entrypoints an author supplies to the CLI.
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { registry } from '../../apps/server/dev/widgets/fixtures.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const directory = 'examples/widgets'
const out = directory + '/dist'
export function buildExamples() {
  mkdirSync(root + out, { recursive: true })
  const extension = Object.fromEntries(Object.entries(registry).filter(([name]) => name.startsWith('demo.')))
  writeFileSync(root + out + '/registry.json', JSON.stringify(extension))
  for (const name of ['readout', 'light', 'calendar', 'dimmer', 'tasks', 'climate', 'capacity', 'switch', 'icon-switch', 'lamp', 'slider', 'warmth', 'stepper', 'button', 'segmented-control', 'media', 'watch', 'watch-face', 'lit-dial', 'blind', 'activity', 'trend', 'compare', 'energy', 'door', 'contributions', 'glance', 'month', 'two-months', 'up-next-month', 'three-days', 'week', 'last-heard', 'sunset', 'date', 'weather-1', 'weather-2', 'weather-3', 'weather', 'weather-today', 'hourly', 'daily', 'forecast', 'now-playing']) {
    execFileSync(process.execPath, ['dev/widgets/widget-cli.ts', 'build', directory + '/' + name + '.ts',
      '--out', out + '/' + name + '.json', '--registry', out + '/registry.json'], { cwd: root, stdio: 'inherit' })
  }
}
if (import.meta.main) buildExamples()

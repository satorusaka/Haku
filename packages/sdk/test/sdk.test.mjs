import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { v2WidgetPackageSchema } from '@haku/contracts'
import { bind, defineWidget, format, GridRepeat, HStack, Icon, Label, palette, ramp, scale, setting, Shape, Toggle, validate, Value, VStack } from '@haku/sdk'
import builtins from '@haku/sdk/builtins'

const cli = fileURLToPath(new URL('../src/cli.ts', import.meta.url))

test('the built-in widgets are valid version 2 packages', () => {
  for (const { package: pkg } of Object.values(builtins)) {
    const result = v2WidgetPackageSchema.safeParse(pkg)
    assert.ok(result.success, `${pkg.key}: ${JSON.stringify(result.error?.issues)}`)
  }
  assert.deepEqual(Object.values(builtins).map(widget => widget.package.key), ['haku.light', 'haku.clock', 'haku.date', 'haku.text'])
})

test('builders compile to the package format and keep preview data out of it', () => {
  const widget = defineWidget({
    key: 'example.lamp', release: '1.0.0', title: 'Lamp', inputs: { light: 'light.power.v1' }, settings: { label: 'Lamp' },
    layouts: { '2x2': VStack([Label(setting('label')), Value(format.percent(bind('light.level')), { accent: true }), Toggle('light', 'setPower', bind('light.isOn'))]) },
    preview: { inputs: { light: { isOn: true, level: 40 } } },
  })
  assert.deepEqual(widget.package.inputs, { light: { capability: 'light.power.v1' } })
  assert.equal(widget.package.layouts[0].footprint, '2x2')
  assert.equal('preview' in widget.package, false)
  assert.deepEqual(validate(widget.package), [])
})

test('extension widgets validate against the capabilities they bring', () => {
  const graph = defineWidget({
    key: 'github.contributions', release: '1.0.0', title: 'Contributions', inputs: { contrib: 'github.contributions.v1' },
    palette: { leaf: { light: '#1a7f37', dark: '#3fb950' } },
    layouts: { '4x2': VStack([HStack([Icon('github'), Label('GitHub')]),
      GridRepeat('contrib.days', { limit: 371, flow: 'column', lines: 7, cell: Shape('roundedSquare', ramp('leaf', scale(bind('item.count'), [0, 8], 5), 5)) })]) },
  })
  assert.deepEqual(validate(graph.package), [{ path: 'inputs.contrib.capability', message: 'Unknown capability github.contributions.v1.' }])
  assert.deepEqual(validate(graph.package, { 'github.contributions.v1': { report: { type: 'object', properties: { total: { type: 'integer' }, days: { type: 'array', maxItems: 371, items: { type: 'object', properties: { count: { type: 'integer' } } } } } }, actions: {} } }), [])
  assert.equal(palette('leaf').palette, 'leaf')
})

test('haku-widget build writes valid packages and check reports issues', () => {
  const dir = mkdtempSync(join(tmpdir(), 'haku-sdk-'))
  const out = execFileSync(process.execPath, [cli, 'build', fileURLToPath(new URL('../builtins/index.ts', import.meta.url)), '--out', dir], { encoding: 'utf8' })
  assert.match(out, /✔ haku\.light 2\.0\.0 \(2x2, 4x2, 2x1, 1x1\)/)
  const light = JSON.parse(readFileSync(join(dir, 'haku.light.widget.json'), 'utf8'))
  assert.equal(light.formatVersion, 2)
  const bad = join(dir, 'bad.ts')
  const sdk = new URL('../src/index.ts', import.meta.url).href
  writeFileSync(bad, `import { defineWidget, Toggle, bind } from '${sdk}'
export default defineWidget({ key: 'example.bad', release: '1', title: 'Bad', inputs: { light: 'light.power.v1' }, layouts: { '2x2': Toggle('light', 'explode', bind('light.isOn')) } })\n`)
  assert.throws(() => execFileSync(process.execPath, [cli, 'check', bad], { encoding: 'utf8', stdio: 'pipe', cwd: fileURLToPath(new URL('..', import.meta.url)) }),
    error => /layouts\.0\.root\.action: light\.power\.v1 has no action explode\./.test(error.stderr))
})

test('haku-widget check reads capability files and reports schema problems', () => {
  const dir = mkdtempSync(join(tmpdir(), 'haku-sdk-caps-'))
  const sdk = new URL('../src/index.ts', import.meta.url).href
  const entry = join(dir, 'graph.ts')
  writeFileSync(entry, `import { defineWidget, VStack, Value, Button, bind } from '${sdk}'
export default defineWidget({ key: 'example.graph', release: '1', title: 'Graph', inputs: { contrib: 'example.contributions.v1' },
  layouts: { '2x2': VStack([Value(bind('contrib.total')), Button('contrib', 'refresh')]) } })\n`)
  const capability = join(dir, 'contributions.capability.json')
  const definition = { name: 'example.contributions.v1', report: { type: 'object', properties: { total: { type: 'integer' } } }, actions: { refresh: { args: { type: 'object', properties: {} } } } }
  writeFileSync(capability, JSON.stringify(definition))
  const cwd = fileURLToPath(new URL('..', import.meta.url))
  assert.match(execFileSync(process.execPath, [cli, 'check', entry, '--capabilities', capability], { encoding: 'utf8', cwd }), /✔ example\.graph/)
  writeFileSync(capability, JSON.stringify({ ...definition, report: { type: 'object', properties: { name: { type: 'string' } } } }))
  assert.throws(() => execFileSync(process.execPath, [cli, 'check', entry, '--capabilities', capability], { encoding: 'utf8', stdio: 'pipe', cwd }),
    error => /report\.properties\.name\.maxLength/.test(error.stderr))
})

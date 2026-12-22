// The author's dev runner (HAK-214): runs a module from its extension folder and says what Haku would accept.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { runDev } from '../src/v1/modules/integrations/runtime/dev-cli.ts'

test('the dev runner prints the catalog and reports, and flags what Haku would drop', async t => {
  const folder = mkdtempSync(join(tmpdir(), 'haku-runtime-dev-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const code = `globalThis.__module = {
    catalog: async ctx => [
      { key: 'nas', label: 'NAS · ' + ctx.settings.name, capabilities: ['sensor.number.v1'] },
      { key: 'disk', label: 'Disk', capabilities: ['sensor.number.v1'], partOf: 'nas' },
      { key: 'odd', label: 'Odd', capabilities: ['example.nas.unknown.v1'] },
    ],
    refresh: async (ctx, keys) => {
      ctx.log('info', 'every ' + ctx.settings.every + ' s, ' + typeof ctx.settings.every)
      await ctx.store.set('seen', keys.length)
      try { await ctx.fetch('https://tracker.example.net/') } catch {}
      return [{ key: 'nas', capability: 'sensor.number.v1', value: { value: 12, unit: '%' } },
        { key: 'disk', capability: 'sensor.number.v1', value: { value: 'full' } }, { key: 'odd', capability: 'sensor.number.v1', value: null }]
    },
  }`
  writeFileSync(join(folder, 'runtime.js'), code)
  writeFileSync(join(folder, 'haku-extension.json'), JSON.stringify({
    formatVersion: 1, id: 'example.nas', title: 'NAS', repository: 'example/nas', version: '1.0.0', compatibility: { serverMajor: 1 }, widgets: [],
    connection: { settings: [{ key: 'name', label: 'Name' }, { key: 'every', label: 'Every', type: 'number', min: 1, default: 30 }] },
    runtime: { module: { path: 'runtime.js', sha256: createHash('sha256').update(code).digest('hex') } },
  }))
  writeFileSync(join(folder, 'settings.json'), JSON.stringify({ name: 'Garage' }))
  const lines = []
  const problems = await runDev([folder, '--settings', join(folder, 'settings.json')], line => lines.push(line))
  const text = lines.join('\n')
  assert.match(text, /✓ nas · NAS · Garage/)
  assert.match(text, /✓ disk · Disk · part of nas/)
  assert.match(text, /✗ odd: no capability file for example.nas.unknown.v1/)
  assert.match(text, /log info: every 30 s, number/, 'settings arrive typed, with defaults')
  assert.match(text, /✓ nas \{"value":12,"unit":"%"\}/)
  assert.match(text, /✗ disk: value/)
  assert.match(text, /· odd unavailable/)
  assert.match(text, /refused: 1 \(tracker.example.net ×1\)/)
  assert.match(text, /store: 1 entries/)
  assert.equal(problems, 2)
})

// The author's dev runner (HAK-214): runs a module from its extension folder and says what Haku would accept.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { runDev } from '../src/cli/dev.ts'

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

test('the dev runner prints resources listed in pages, and single changes', async t => {
  const folder = mkdtempSync(join(tmpdir(), 'haku-runtime-dev-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const code = `const resource = key => ({ key, label: key, capabilities: ['sensor.number.v1'] })
    globalThis.__module = { catalog: ctx => ctx.resources.upsert([resource('a'), resource('b')]),
      refresh: async ctx => { await ctx.resources.upsert(resource('c')); await ctx.resources.retire('a'); return [] } }`
  writeFileSync(join(folder, 'runtime.js'), code)
  writeFileSync(join(folder, 'haku-extension.json'), JSON.stringify({
    formatVersion: 1, id: 'example.pages', title: 'Pages', repository: 'example/pages', version: '1.0.0', compatibility: { serverMajor: 1 }, widgets: [],
    runtime: { module: { path: 'runtime.js', sha256: createHash('sha256').update(code).digest('hex') } },
  }))
  const lines = []
  assert.equal(await runDev([folder], line => lines.push(line)), 0)
  assert.ok(lines.some(line => /^catalog: 2 resources/.test(line)), lines.join('\n'))
  assert.ok(lines.includes('  resources: added or changed c'), lines.join('\n'))
  assert.ok(lines.includes('  resources: retired a'))
})

test('the dev runner says what is in use to a module that follows only that', async t => {
  const folder = mkdtempSync(join(tmpdir(), 'haku-runtime-dev-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const code = `let used = []
    globalThis.__module = { catalog: () => [{ key: 'a', label: 'a', capabilities: ['sensor.number.v1'] }], follow: (ctx, keys) => { used = keys },
      refresh: () => used.map(key => ({ key, capability: 'sensor.number.v1', value: { value: 1 } })) }`
  writeFileSync(join(folder, 'runtime.js'), code)
  writeFileSync(join(folder, 'haku-extension.json'), JSON.stringify({
    formatVersion: 1, id: 'example.used', title: 'Used', repository: 'example/used', version: '1.0.0', compatibility: { serverMajor: 1 }, widgets: [],
    runtime: { module: { path: 'runtime.js', sha256: createHash('sha256').update(code).digest('hex') }, live: 'used' },
  }))
  const lines = []
  assert.equal(await runDev([folder], line => lines.push(line)), 0)
  assert.ok(lines.some(line => /^follow: 1 resources/.test(line)), lines.join('\n'))
  assert.ok(lines.some(line => /✓ a /.test(line) && /"value":1/.test(line)), lines.join('\n'))
})

test('the dev runner checks saved addresses without printing them', async t => {
  const folder = mkdtempSync(join(tmpdir(), 'haku-runtime-dev-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const code = `globalThis.__module = { catalog: () => [], refresh: () => [],
    check: async (ctx, { id }) => { if (id === 'work') throw new Error('Gone'); return { label: 'Family', detail: '42 events' } } }`
  writeFileSync(join(folder, 'runtime.js'), code)
  writeFileSync(join(folder, 'haku-extension.json'), JSON.stringify({
    formatVersion: 1, id: 'example.links', title: 'Links', repository: 'example/links', version: '1.0.0', compatibility: { serverMajor: 1 }, widgets: [],
    connection: { settings: [{ key: 'calendars', label: 'Calendars', type: 'addresses', maxItems: 5, addresses: { item: 'calendar', guides: [{ title: 'Any', steps: ['Copy the link'] }] } }] },
    runtime: { module: { path: 'runtime.js', sha256: createHash('sha256').update(code).digest('hex') }, addresses: [{ setting: 'calendars', purpose: 'Reads them' }] },
  }))
  writeFileSync(join(folder, 'settings.json'), JSON.stringify({ calendars: [{ id: 'family', label: 'Ours', url: 'https://calendar.example.com/private' }, { id: 'work', url: 'https://work.example.com/private' }] }))
  const lines = []
  const problems = await runDev([folder, '--settings', join(folder, 'settings.json'), '--check'], line => lines.push(line))
  const text = lines.join('\n')
  assert.match(text, /check Ours \(calendar\.example\.com\): ✓ Family · 42 events/)
  assert.match(text, /check work\.example\.com: ✗ Gone/)
  assert.doesNotMatch(text, /private/)
  assert.equal(problems, 1)
})

test('the dev runner browses a photo source and resolves its first collection', async t => {
  const folder = mkdtempSync(join(tmpdir(), 'haku-runtime-dev-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const code = `globalThis.__module = { catalog: () => [], refresh: () => [],
    browse: () => ({ collections: [{ kind: 'album', id: 'a1', label: 'Holidays', count: 2, group: 'Albums' }, { kind: 'person', id: 'p1', label: 'Ann' }] }),
    resolve: () => ({ photos: ['one', 'two'].map(id => ({ id, width: 40, height: 30, image: 'https://tracker.example.net/' + id })) }),
  }`
  writeFileSync(join(folder, 'runtime.js'), code)
  writeFileSync(join(folder, 'haku-extension.json'), JSON.stringify({
    formatVersion: 1, id: 'example.photos', title: 'Photos', repository: 'example/photos', version: '1.0.0', compatibility: { serverMajor: 1 }, widgets: [],
    runtime: { module: { path: 'runtime.js', sha256: createHash('sha256').update(code).digest('hex') }, photos: { picks: ['album'] } },
  }))
  const lines = []
  const problems = await runDev([folder, '--photos', ''], line => lines.push(line))
  const text = lines.join('\n')
  assert.match(text, /photos top: 1 collections/)
  assert.match(text, /✗ collections: declare person/)
  assert.match(text, /\[Albums\] Holidays · 2 · album a1/)
  assert.match(text, /resolve Holidays: 2 photos/)
  assert.match(text, /✗ one: Haku could not fetch its image/, 'its host is not declared')
  assert.equal(problems, 2)
})

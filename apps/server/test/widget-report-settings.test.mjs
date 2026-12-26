// Reports a module makes for one widget's settings (HAK-723): the query, the shared cache, and a connected module.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { v2StandardCapabilities } from '@haku/contracts'
import { runtimeDeclarationSchema } from '@haku/extension-host/registry'
import { connectRuntimeModule } from '../src/v1/modules/integrations/runtime/session.ts'
import { createReportCache, reportQuery } from '../src/v1/modules/runtime/reports.ts'

const capability = 'sensor.number.v1'

test('the query takes a few plain values', () => {
  const ask = settings => reportQuery.safeParse({ capability, settings: typeof settings === 'string' ? settings : JSON.stringify(settings) })
  assert.deepEqual(ask({ sort: 'title', lists: ['a', 'b'], most: 3, all: false, none: null }).data.settings, { sort: 'title', lists: ['a', 'b'], most: 3, all: false, none: null })
  for (const wrong of ['nope', '[]', { deep: { a: 1 } }, { 'not a name': 1 }, { long: 'x'.repeat(5000) }, Object.fromEntries(Array.from({ length: 17 }, (_, index) => ['s' + index, 1]))]) {
    assert.ok(!ask(wrong).success, JSON.stringify(wrong).slice(0, 60))
  }
})

test('widgets with the same settings share an answer until it is old or the resource reports anew', async () => {
  let now = 0, asked = 0
  const cache = createReportCache(() => now)
  const get = (settings, follows = 'r1', answer = { value: { value: ++asked } }) => cache.get('one', capability, settings, follows, async () => answer)
  const count = async (settings, follows) => { const before = asked; await cache.get('one', capability, settings, follows, async () => { asked++; return { value: { value: asked } } }); return asked - before }
  assert.equal(await count({ a: 1, b: 2 }, 'r1'), 1)
  assert.equal(await count({ b: 2, a: 1 }, 'r1'), 0, 'in any order')
  assert.equal(await count({ a: 2, b: 2 }, 'r1'), 1, 'other settings')
  assert.equal(await count({ a: 1, b: 2 }, 'r2'), 1, 'a new report of the resource')
  now = 31_000
  assert.equal(await count({ a: 1, b: 2 }, 'r2'), 1, 'after half a minute')
  await assert.rejects(get({ a: 9 }, 'r1', null), { code: 'REPORT_UNAVAILABLE' })
  assert.equal(await get({ a: 8 }, 'r1', { value: null }), null)
  assert.equal([...cache.of('one')].length, 2)
  assert.equal([...cache.of('two')].length, 0)
})

const catalog = `catalog: async () => ['a', 'broken', 'down', 'own'].map(key => ({ key, label: key, capabilities: ['${capability}'] })),
  refresh: async (ctx, keys) => keys.map(key => ({ key, capability: '${capability}', value: { value: 1, digits: 0 } })),`
const code = `globalThis.__module = { ${catalog}
  report: async (ctx, { key, capability, settings }) => {
    if (key === 'down') throw new Error('Service is down')
    if (key === 'broken') return { value: 'many' }
    if (key === 'own') return null
    return { value: settings.most, digits: 0, unit: capability.slice(0, 6) }
  } }`
async function connect(t, source) {
  const updates = []
  const session = await connectRuntimeModule({
    integrationId: randomUUID(), generation: randomUUID(), endpoint: 'haku-runtime://rep', capabilities: v2StandardCapabilities, context: { settings: {} },
  }, async update => { updates.push(update) }, {
    runtimeModules: new Map([['rep', { name: 'rep', code: source, runtime: runtimeDeclarationSchema.parse({ refreshSeconds: 60 }), trustedCertificates: {} }]]), runtimeTesting: { refreshMs: 60_000 },
  })
  t.after(async () => { session.close(); await session.closed })
  const deadline = Date.now() + 15_000
  while (!updates.some(update => update.type === 'baseline.end') && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 20))
  return session
}

test('a connected module answers for a widget’s settings, and its mistakes show in its log', async t => {
  const session = await connect(t, code)
  assert.deepEqual(await session.report('a', capability, { most: 7 }), { value: { value: 7, digits: 0, unit: 'sensor' } })
  assert.deepEqual(await session.report('own', capability, {}), { value: null })
  assert.equal(await session.report('down', capability, {}), undefined)
  assert.equal(await session.report('broken', capability, {}), undefined)
  const status = await session.status()
  assert.deepEqual([status.calls.report, status.failedCalls], [4, 2])
  assert.ok(status.logs.some(line => /report: broken: value/.test(line.message)), JSON.stringify(status.logs))
})

test('without a report handler, the resource’s own report serves and nothing counts as failed', async t => {
  const session = await connect(t, `globalThis.__module = { ${catalog} }`)
  assert.deepEqual(await session.report('a', capability, { most: 7 }), { value: null })
  const status = await session.status()
  assert.deepEqual([status.failedCalls, status.logs], [0, []])
})

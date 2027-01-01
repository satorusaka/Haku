// Large and changing resource lists (HAK-561): a module lists its resources in pages and changes single ones afterwards.
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { test } from 'node:test'
import pg from 'pg'
import { v2StandardCapabilities } from '@haku/contracts'
import { runtimeDeclarationSchema } from '@haku/extension-host/registry'
import { acquireV1Database, inV1Transaction } from '../src/v1/database.ts'
import { activeCatalogIdentities, applyResourceChanges, beginCatalogConnection, registerIntegration, replaceResourceCatalog } from '../src/v1/modules/integrations/catalog.ts'
import { integrationCredentialCipher } from '../src/v1/modules/integrations/credentials.ts'
import { connectRuntimeModule } from '../src/v1/modules/integrations/runtime/session.ts'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { dropTestDatabase } from '../test-support/database.mjs'

const number = 'sensor.number.v1'
/** Runs a module whose `options` handler does what a test asks, and keeps what the session tells Haku. */
async function start(body, { settings = [] } = {}) {
  const code = `
const resource = (key, label = 'Sensor ' + key) => ({ key: String(key), label, capabilities: ['${number}'] })
const refresh = async (ctx, keys) => keys.map(key => ({ key, capability: '${number}', value: { value: 1, unit: '°C' } }))
const attempt = async work => { try { await work(); return [{ value: 'ok', label: 'ok' }] } catch (error) { return [{ value: 'refused', label: error.message.slice(0, 100) }] } }
globalThis.__module = { refresh, ${body} }`
  const runtime = runtimeDeclarationSchema.parse({ settings: [{ key: 'page', type: 'choices' }, ...settings] })
  const registry = new Map([['many', { name: 'many', code, runtime, trustedCertificates: {} }]])
  const updates = []
  const session = await connectRuntimeModule({
    integrationId: randomUUID(), generation: randomUUID(), endpoint: 'haku-runtime://many', capabilities: v2StandardCapabilities,
    context: { settings: {}, household: null },
  }, async update => { updates.push(update) }, { runtimeModules: registry, runtimeTesting: { refreshMs: 60_000 } })
  const until = async (ready, what) => {
    const deadline = Date.now() + 15_000
    while (!ready() && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 10))
    assert.ok(ready(), what)
  }
  await until(() => updates.some(update => update.type === 'baseline.end'), 'the module connects')
  return {
    session, updates, until,
    changes: () => updates.filter(update => update.type === 'resources.changed'),
    reported: key => updates.some(update => update.type === 'observations' && update.observations.some(item => item.key === key)),
    ask: async query => (await session.options({ key: 'page', label: 'Page', type: 'choices' }, { query, form: null, field: null, fields: {} }, {})).options[0]?.label,
  }
}

test('a module lists more resources than one result holds, page by page', async () => {
  const { session, updates } = await start(`
    catalog: async ctx => {
      for (let start = 0; start < 5000; start += 250) await ctx.resources.upsert(Array.from({ length: 250 }, (_, index) => resource(start + index)))
      await ctx.resources.retire('4999')
      return [resource(0, 'Listed last'), resource('extra')]
    }`)
  try {
    const { resources } = updates.find(update => update.type === 'catalog.complete')
    assert.equal(resources.length, 5000)
    assert.equal(resources.find(({ key }) => key === '0').label, 'Listed last', 'what catalog returns wins over its pages')
    assert.ok(resources.some(({ key }) => key === 'extra') && !resources.some(({ key }) => key === '4999'))
  } finally { session.close() }
  assert.equal(await session.closed, 'stopped')
})

test('changing one resource tells Haku about that one only', async () => {
  const { session, changes, until, reported, ask } = await start(`
    catalog: async () => [resource('a'), resource('b'), resource('c')],
    options: (ctx, setting, { query }) => attempt(async () => {
      if (query === 'rename') { await ctx.resources.upsert(resource('a', 'First name')); await ctx.resources.upsert([resource('a', 'Kitchen'), resource('b')]) }
      if (query === 'add') await ctx.resources.upsert(resource('d'))
      if (query === 'retire') await ctx.resources.retire(['c', 'never listed'])
    })`)
  try {
    assert.equal(await ask('rename'), 'ok')
    await until(() => changes().at(-1)?.upserts[0]?.label === 'Kitchen', 'the rename arrives')
    assert.deepEqual([...new Set(changes().flatMap(change => change.upserts.map(({ key }) => key)))], ['a'], 'a resource that stayed the same is left out')

    assert.equal(await ask('add'), 'ok')
    await until(() => reported('d'), 'a new resource is read at once')
    assert.deepEqual(changes().at(-1).upserts.map(({ key }) => key), ['d'])

    assert.equal(await ask('retire'), 'ok')
    await until(() => changes().at(-1).retiredKeys.length, 'the retirement arrives')
    assert.deepEqual(changes().at(-1).retiredKeys, ['c'])
    assert.deepEqual(changes().at(-1).upserts, [])
  } finally { session.close() }
  assert.equal(await session.closed, 'stopped')
})

test('a change Haku cannot take is refused to the module, and the connection stays up', async () => {
  const { session, changes, until, ask } = await start(`
    catalog: async ctx => {
      for (let start = 0; start < 9999; start += 250) await ctx.resources.upsert(Array.from({ length: Math.min(250, 9999 - start) }, (_, index) => resource(start + index)))
    },
    options: (ctx, setting, { query }) => attempt(() => ctx.resources.upsert({
      shape: [{ key: 'x', capabilities: [] }],
      capability: [{ ...resource('x'), capabilities: ['sensor.nonsense.v1'] }],
      many: [resource('x'), resource('y')],
      last: [resource('x')],
      more: [resource('y')],
    }[query]))`)
  try {
    assert.match(await ask('shape'), /Resource x: label/)
    assert.match(await ask('capability'), /no capability sensor\.nonsense\.v1/)
    assert.match(await ask('many'), /at most 10,000 resources/)
    assert.deepEqual(changes(), [], 'nothing of a refused change is kept')
    assert.equal(await ask('last'), 'ok')
    assert.match(await ask('more'), /at most 10,000/, 'a change on its way counts')
    await until(() => changes().length, 'the last one that fits is listed')
  } finally { session.close() }
  assert.equal(await session.closed, 'stopped')
})

test('saving settings lists everything again, and changes keep working after it', async () => {
  const { session, changes, until, ask } = await start(`
    catalog: async ctx => { await ctx.resources.upsert([resource('a'), ...(ctx.settings.page ?? []).map(({ value }) => resource(value))]) },
    options: ctx => attempt(() => ctx.resources.upsert(resource('single')))`)
  try {
    assert.equal(await ask('add'), 'ok')
    assert.equal(await session.applySettings({ page: JSON.stringify([{ value: 'b', label: 'B' }]) }), true)
    // Whether the single change was recorded before the save or not, the new list decides.
    const live = new Set(['a'])
    for (const change of changes()) {
      for (const key of change.retiredKeys) live.delete(key)
      for (const { key } of change.upserts) live.add(key)
    }
    assert.deepEqual([...live].sort(), ['a', 'b'])
    const before = changes().length
    assert.equal(await ask('add'), 'ok')
    await until(() => changes().length > before, 'a later change still arrives')
    assert.deepEqual(changes().at(-1).upserts.map(({ key }) => key), ['single'])
  } finally { session.close() }
  assert.equal(await session.closed, 'stopped')
})

test('saving settings that replace more resources than one update holds lists exactly the new ones', async () => {
  const { session, changes } = await start(`
    catalog: async ctx => { const from = ctx.settings.page ? 130 : 0; await ctx.resources.upsert(Array.from({ length: 250 }, (_, index) => resource(from + index))) },
    options: () => []`)
  try {
    assert.equal(await session.applySettings({ page: JSON.stringify([{ value: 'next', label: 'Next' }]) }), true)
    assert.ok(changes().every(change => change.upserts.length + change.retiredKeys.length <= 100))
    assert.deepEqual(changes().flatMap(change => change.retiredKeys), Array.from({ length: 130 }, (_, index) => String(index)))
    assert.deepEqual(changes().flatMap(change => change.upserts.map(({ key }) => key)), Array.from({ length: 250 }, (_, index) => String(130 + index)))
  } finally { session.close() }
  assert.equal(await session.closed, 'stopped')
})

const database = process.env.HAKU_V1_TEST_DATABASE_URL
test('10,000 resources are saved whole, and a change writes only what it names', { skip: !database }, async t => {
  const suffix = randomBytes(8).toString('hex')
  const name = `haku_resources_${suffix}`
  const role = `haku_resources_serve_${suffix}`
  const rolePassword = randomBytes(24).toString('hex')
  const admin = new pg.Client({ connectionString: database })
  await admin.connect()
  let pool
  t.after(async () => {
    try {
      await pool?.end()
      await dropTestDatabase(admin, name, role)
    } finally { await admin.end() }
  })
  await admin.query(`CREATE DATABASE ${name}`)
  await admin.query(`CREATE ROLE ${role} LOGIN PASSWORD '${rolePassword}'`)
  const url = new URL(database)
  url.pathname = '/' + name
  const migration = await acquireV1Database(url.href, 'migrate', () => {})
  try { await migrateV1Schema(migration.client, await readV1Migrations(), role) } finally { await migration.close() }
  url.username = role
  url.password = rolePassword
  // As the server connects: a statement that takes over 2 s fails.
  pool = new pg.Pool({ connectionString: url.href, query_timeout: 2000 })

  const cipher = integrationCredentialCipher(randomBytes(32))
  const source = await inV1Transaction(pool, db => registerIntegration(db, cipher,
    { name: 'House', kind: 'extension', endpoint: 'haku-runtime://haku.home-assistant', credential: 'token' }, randomUUID()))
  const { generation } = await inV1Transaction(pool, db => beginCatalogConnection(db, cipher, source.id))
  const resources = Array.from({ length: 10_000 }, (_, order) => ({ key: `sensor.${order}`, label: `Sensor ${order}`, capabilities: [number], order }))
  assert.ok(await inV1Transaction(pool, db => replaceResourceCatalog(db, source.id, generation, 1, resources)))
  const versions = async () => new Map((await pool.query('SELECT external_key, xmin::text AS version FROM haku_v1.resources WHERE integration_id = $1 AND retired_at IS NULL', [source.id])).rows.map(row => [row.external_key, row.version]))
  const written = (before, after) => [...after].filter(([key, version]) => before.get(key) !== version).map(([key]) => key)

  const first = await versions()
  assert.equal(first.size, 10_000)
  const upserts = [{ ...resources[0], label: 'Kitchen' }, resources[1]]
  const touched = await inV1Transaction(pool, async db => {
    assert.ok(await applyResourceChanges(db, source.id, generation, 2, { upserts, retiredKeys: ['sensor.2'] }))
    return activeCatalogIdentities(db, source.id, upserts.map(({ key }) => key))
  })
  assert.deepEqual(touched.map(({ key }) => key).sort(), ['sensor.0', 'sensor.1'])
  const second = await versions()
  assert.deepEqual(written(first, second), ['sensor.0'], 'a resource that stayed the same is not written')
  assert.equal(second.size, 9_999)

  // A reconnect lists everything again and writes only what differs.
  const again = await inV1Transaction(pool, db => beginCatalogConnection(db, cipher, source.id))
  assert.ok(await inV1Transaction(pool, db => replaceResourceCatalog(db, source.id, again.generation, 1, [upserts[0], ...resources.slice(1)])))
  assert.deepEqual(written(second, await versions()), ['sensor.2'])
})

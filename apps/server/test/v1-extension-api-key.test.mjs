// API key sign-in for extensions (HAK-540): a module says its key was refused, and the connection stops with the reason.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { v2StandardCapabilities } from '@haku/contracts'
import { startRunner } from '@haku/extension-host/host'
import { runtimeDeclarationSchema } from '@haku/extension-host/registry'
import { connectRuntimeModule } from '../src/v1/modules/integrations/runtime/session.ts'

const key = 'made-up-key-4f1c9a'
const settings = [{ key: 'key', secret: true, sendTo: ['api.example.com'] }]
const declare = (change = {}) => runtimeDeclarationSchema.parse({ network: [{ host: 'api.example.com', purpose: 'Photos' }], settings, apiKey: 'key', ...change })
const listed = `[{ key: 'a', label: 'A', capabilities: ['sensor.number.v1'] }]`
const reported = `keys.map(key => ({ key, capability: 'sensor.number.v1', value: { value: 1, unit: '%' } }))`

async function connect(t, code, runtime = declare()) {
  const updates = []
  const session = await connectRuntimeModule({
    integrationId: randomUUID(), generation: randomUUID(), endpoint: 'haku-runtime://photos', capabilities: v2StandardCapabilities, context: { settings: { key } },
  }, async update => { updates.push(update.type) }, {
    runtimeModules: new Map([['photos', { name: 'photos', code: `globalThis.__module = ${code}`, runtime, trustedCertificates: {} }]]), runtimeTesting: { refreshMs: 30 },
  })
  t.after(() => session.close())
  return { session, updates }
}

test('a key refused while connecting ends as invalid credentials, with the module’s reason', { timeout: 20_000 }, async t => {
  const { session } = await connect(t, `{ catalog: async ctx => { throw ctx.keyRejected('This key is missing the album.read permission.') }, refresh: () => [] }`)
  assert.equal(await session.closed, 'invalidCredentials')
  assert.equal(session.problem(), 'This key is missing the album.read permission.')
})

test('a key refused by the first refresh never reaches the baseline', { timeout: 20_000 }, async t => {
  const { session, updates } = await connect(t, `{ catalog: () => ${listed}, refresh: async ctx => { throw ctx.keyRejected() } }`)
  assert.equal(await session.closed, 'invalidCredentials')
  assert.equal(session.problem(), undefined, 'Studio has its own words when the module gives none')
  assert.ok(!updates.includes('baseline.end'))
})

test('a key that stops working later ends the connection at once', { timeout: 20_000 }, async t => {
  const { session, updates } = await connect(t, `{ catalog: () => ${listed}, refresh: async (ctx, keys) => {
    const count = (await ctx.store.get('count') ?? 0) + 1; await ctx.store.set('count', count)
    if (count > 2) throw ctx.keyRejected('The key was deleted.')
    return ${reported}
  } }`)
  assert.equal(await session.closed, 'invalidCredentials')
  assert.equal(session.problem(), 'The key was deleted.')
  assert.ok(updates.includes('baseline.end'))
})

test('an extension without an API key can’t claim one was refused', { timeout: 20_000 }, async t => {
  const { session } = await connect(t, `{ catalog: async ctx => { throw ctx.keyRejected('No.') }, refresh: () => [] }`, declare({ apiKey: undefined }))
  assert.equal(await session.closed, 'offline')
})

test('a secret a service repeats back stays out of errors, reasons and logs', { timeout: 20_000 }, async t => {
  const logs = []
  const runner = await startRunner({
    runtime: declare(), values: { key }, household: null, onLog: (level, message) => logs.push(message), resolve: async () => ['8.8.8.8'],
    respond: async sent => ({ status: 401, headers: {}, body: Buffer.from(`Unknown key ${sent.headers['x-api-key']}`) }),
    code: `globalThis.__module = {
      catalog: async ctx => {
        const text = await (await ctx.fetch('https://api.example.com/', { headers: { 'x-api-key': ctx.secret('key') } })).text()
        ctx.log('warn', text); throw ctx.keyRejected(text)
      },
      refresh: async ctx => { throw new Error(await (await ctx.fetch('https://api.example.com/', { headers: { 'x-api-key': ctx.secret('key') } })).text()) },
    }`,
  })
  t.after(() => runner.stop())
  const refused = await runner.call('catalog', [])
  assert.deepEqual([refused.keyRejected, refused.error], ['Unknown key •••', 'Unknown key •••'])
  assert.equal((await runner.call('refresh', [[]])).error, 'Error: Unknown key •••')
  assert.deepEqual(logs, ['Unknown key •••'])
})

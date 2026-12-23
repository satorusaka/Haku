import assert from 'node:assert/strict'
import test from 'node:test'
import { ModuleError, startModule } from 'haku-sdk/testing'

const settings = { address: '192.168.1.20:8080', apiKey: 'made-up-key' }
const start = (respond: () => Response) => startModule({ settings, respond })

test('counts unread articles with the Owner’s key', async t => {
  const module = await start(() => Response.json({ count: 12 }))
  t.after(() => module.stop())
  await module.catalog()
  assert.deepEqual(await module.refresh(), [{ key: 'unread', capability: 'sensor.number.v1', value: { value: 12, unit: 'articles', digits: 0 } }])
  assert.equal(module.requests[0]!.headers['x-api-key'], 'made-up-key')
})

test('says when the key is wrong, or can’t read articles', async t => {
  for (const [status, reason] of [[401, /doesn’t know this key/], [403, /articles\.read permission/]] as const) {
    const module = await start(() => new Response('', { status }))
    t.after(() => module.stop())
    await assert.rejects(module.catalog(), (error: unknown) => error instanceof ModuleError && reason.test(error.keyRejected ?? ''))
  }
})

test('doesn’t blame the key when the server is down', async t => {
  const module = await start(() => new Response('', { status: 503 }))
  t.after(() => module.stop())
  await assert.rejects(module.catalog(), (error: unknown) => error instanceof ModuleError && error.keyRejected === undefined && /answered 503/.test(error.message))
})

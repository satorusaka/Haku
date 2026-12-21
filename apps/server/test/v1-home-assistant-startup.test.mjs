// While Home Assistant starts (after an update, say), its integrations are still loading and it lists only some of its
// entities. A catalog taken then retires the rest, and they come back under new resource ids, leaving every widget bound
// to them on an unavailable resource. The connection waits until Home Assistant says it is running.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { networkInterfaces } from 'node:os'
import { test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { connectHomeAssistant } from '../src/v1/modules/integrations/providers/home-assistant/session.ts'
import { fakeHomeAssistant } from '../test-support/fake-ha-v1.mjs'

const address = Object.values(networkInterfaces()).flat().find(item =>
  item?.family === 'IPv4' && /^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(item.address))?.address

test('Home Assistant is not catalogued until it says it is running', { skip: !address, timeout: 12000 }, async t => {
  const fixture = await fakeHomeAssistant(t, address)
  fixture.runState = 'STARTING'
  const updates = []
  const starting = await connectHomeAssistant({ endpoint: fixture.origin, credential: fixture.credential, generation: randomUUID() },
    async update => { updates.push(update) })
  t.after(() => starting.close())
  assert.equal(await starting.closed, 'offline', 'it tries again later, with the usual backoff')
  assert.deepEqual(updates.map(update => update.type), [], 'no ready, and no catalog that would retire its devices')

  fixture.runState = 'RUNNING'
  const running = await connectHomeAssistant({ endpoint: fixture.origin, credential: fixture.credential, generation: randomUUID() },
    async update => { updates.push(update) })
  t.after(() => running.close())
  for (let attempt = 0; attempt < 200 && !updates.some(update => update.type === 'catalog.complete'); attempt++) await sleep(10)
  assert.ok(updates.find(update => update.type === 'catalog.complete').resources.some(resource => resource.key === fixture.registryId))
})

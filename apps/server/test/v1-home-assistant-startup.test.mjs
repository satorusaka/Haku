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

test('an entity that a reload removes and adds back keeps its resource, reading unavailable meanwhile', { skip: !address, timeout: 12000 }, async t => {
  const fixture = await fakeHomeAssistant(t, address)
  const updates = []
  const session = await connectHomeAssistant({ endpoint: fixture.origin, credential: fixture.credential, generation: randomUUID() },
    async update => { updates.push(update) })
  t.after(() => session.close())
  const waitFor = async predicate => {
    for (let attempt = 0; attempt < 300; attempt++) { const found = predicate(); if (found) return found; await sleep(10) }
    assert.fail('Expected adapter update was not received.')
  }
  await waitFor(() => updates.some(update => update.type === 'baseline.end'))
  const key = fixture.registryId
  const reported = availability => updates.some(update => update.type === 'observations' && !update.baseline &&
    update.observations.some(item => item.key === key && item.availability === availability))

  // Its integration reloads: the state goes away, but the entity is still registered.
  const [light] = fixture.states
  fixture.stateChange(fixture.entityId, null, light)
  await waitFor(() => reported('unavailable'))
  await sleep(100)
  assert.equal(await Promise.race([session.closed, sleep(50, 'open')]), 'open', 'no reconnect that would retire it')
  assert.ok(!updates.some(update => update.type === 'resources.changed' && update.retiredKeys.includes(key)))

  // Back after the reload, as the same resource.
  fixture.stateChange(fixture.entityId, { ...light, state: 'on', last_updated: new Date().toISOString() }, null)
  await waitFor(() => reported('ready'))
  assert.equal(updates.filter(update => update.type === 'catalog.complete').length, 1)
})

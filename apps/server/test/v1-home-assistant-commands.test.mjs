import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { networkInterfaces } from 'node:os'
import test from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { extension, connectHomeAssistant } from '../test-support/connect-home-assistant.mjs'
import { fakeHomeAssistant } from '../test-support/fake-ha-v1.mjs'

const address = Object.values(networkInterfaces()).flat().find(item =>
  item?.family === 'IPv4' && /^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(item.address))?.address

async function waitFor(predicate) {
  for (let attempt = 0; attempt < 200; attempt++) {
    const result = predicate()
    if (result) return result
    await sleep(10)
  }
  assert.fail('Expected adapter event was not received.')
}

test('Home Assistant only invokes typed power on the currently registered light', { skip: !address, timeout: 12000 }, async t => {
  const fixture = await fakeHomeAssistant(t, address)
  const open = async () => {
    const updates = []
    const session = await connectHomeAssistant({
      endpoint: fixture.origin, credential: fixture.credential, generation: randomUUID(),
    }, async update => { updates.push(update) })
    t.after(() => session.close())
    return { session, updates }
  }
  const invocation = (overrides = {}) => ({
    invocationId: randomUUID(), key: fixture.registryId, capability: 'light.power.v1', action: 'setPower',
    args: { isOn: true }, expiresAt: new Date(Date.now() + 2000).toISOString(), ...overrides,
  })
  const send = async ({ session, updates }, action) => {
    assert.equal(session.invoke(action), true)
    return (await waitFor(() => updates.find(update => update.type === 'result' && update.invocationId === action.invocationId))).outcome
  }
  const first = await open()
  assert.equal(first.session.invoke(invocation()), false)
  await waitFor(() => first.updates.some(update => update.type === 'baseline.end'))
  assert.equal(await first.session.declines(invocation({ key: fixture.registry[1].id })), true)
  assert.equal(await first.session.declines(invocation({ args: { isOn: true, extra: 1 } })), true)
  assert.equal(await first.session.declines(invocation({ action: 'toggle' })), true)
  assert.equal(first.session.invoke(invocation({ expiresAt: new Date(0).toISOString() })), false)

  assert.equal(await send(first, invocation()), 'accepted')
  assert.equal(await send(first, invocation({ args: { isOn: false } })), 'accepted')
  assert.deepEqual(fixture.serviceCalls, ['turn_on', 'turn_off'].map(service => ({
    type: 'call_service', domain: 'light', service, target: { entity_id: fixture.entityId },
  })))
  assert.equal(first.updates.filter(update => update.type === 'observations').length, 1)

  const originalState = fixture.states[0]
  fixture.stateChange(fixture.entityId, { ...originalState, state: 'unavailable', last_updated: '2026-01-01T01:02:04Z' })
  await waitFor(() => first.updates.some(update => update.type === 'observations' && !update.baseline))
  assert.equal(await first.session.declines(invocation()), true)
  fixture.stateChange(fixture.entityId, { ...originalState, last_updated: '2026-01-01T01:02:05Z' })
  await waitFor(() => first.updates.filter(update => update.type === 'observations').length === 3)

  const registry = fixture.registry
  const renamed = 'light.renamed_fixture_front'
  fixture.registry = [{ ...registry[0], id: randomUUID().replaceAll('-', '') }, ...registry.slice(1)]
  assert.equal(await send(first, invocation()), 'declined')
  fixture.registry = registry.slice(1)
  assert.equal(await send(first, invocation()), 'declined')
  fixture.registry = [{ ...registry[0], disabled_by: 'user' }, ...registry.slice(1)]
  assert.equal(await send(first, invocation()), 'declined')
  assert.equal(fixture.serviceCalls.length, 2)

  fixture.states = [{ ...originalState, entity_id: renamed }]
  fixture.registry = [{ ...registry[0], entity_id: renamed }, ...registry.slice(1)]
  fixture.stateChange(fixture.entityId, null)
  // The built-in connection starts over for a new name. The extension lists again, and the resource stays.
  if (extension) fixture.registryChange(renamed, { entity_id: fixture.entityId })
  else assert.equal(await first.session.closed, 'offline')
  const second = extension ? first : await open()
  await waitFor(() => extension ? fixture.follows(renamed) : second.updates.some(update => update.type === 'baseline.end'))
  assert.equal(await send(second, invocation()), 'accepted')
  assert.deepEqual(fixture.serviceCalls.at(-1).target, { entity_id: renamed })

  fixture.serviceReply = () => ({ success: false, error: { code: 'unauthorized', message: 'private error details' } })
  assert.equal(await send(second, invocation()), 'declined')
  fixture.serviceReply = () => ({ success: false, error: { code: 'home_assistant_error' } })
  assert.equal(await send(second, invocation()), 'unknown')

  // Haku itself doesn't hand an extension a command that expired, and a module's answers have a time limit of their own.
  if (extension) return
  const beforeExpiry = fixture.serviceCalls.length
  fixture.beforeRegistryReply = () => sleep(300)
  const expiring = invocation({ expiresAt: new Date(Date.now() + 180).toISOString() })
  assert.equal(second.session.invoke(expiring), true)
  assert.equal(second.session.invoke(invocation()), false)
  assert.equal((await waitFor(() => second.updates.find(update => update.invocationId === expiring.invocationId))).outcome, 'declined')
  assert.equal(fixture.serviceCalls.length, beforeExpiry)
  fixture.beforeRegistryReply = async () => {}

  fixture.serviceReply = () => undefined
  const silent = invocation({ expiresAt: new Date(Date.now() + 300).toISOString() })
  assert.equal(await send(second, silent), 'unknown')
  assert.equal(fixture.serviceCalls.length, beforeExpiry + 1)
  assert.equal(second.session.invoke(invocation()), true)
  await waitFor(() => fixture.serviceCalls.length === beforeExpiry + 2)
  fixture.disconnect()
  assert.equal(await second.session.closed, 'offline')
  assert.equal(second.session.invoke(invocation()), false)
})

test('Home Assistant sets light brightness as a percentage, and level 0 turns the light off (HAK-99)', { skip: !address, timeout: 12000 }, async t => {
  const fixture = await fakeHomeAssistant(t, address)
  const updates = []
  const session = await connectHomeAssistant({ endpoint: fixture.origin, credential: fixture.credential, generation: randomUUID() }, async update => { updates.push(update) })
  t.after(() => session.close())
  await waitFor(() => updates.some(update => update.type === 'baseline.end'))
  const invocation = args => ({
    invocationId: randomUUID(), key: fixture.registryId, capability: 'light.power.v1', action: 'setLevel', args, expiresAt: new Date(Date.now() + 2000).toISOString(),
  })
  const send = async action => {
    assert.equal(session.invoke(action), true)
    return (await waitFor(() => updates.find(update => update.type === 'result' && update.invocationId === action.invocationId))).outcome
  }
  for (const args of [{ level: 101 }, { level: 12.5 }, { level: '40' }, { level: 40, isOn: true }, {}]) assert.equal(await session.declines(invocation(args)), true)
  assert.equal(await send(invocation({ level: 40 })), 'accepted')
  assert.equal(await send(invocation({ level: 0 })), 'accepted')
  assert.deepEqual(fixture.serviceCalls, [
    { type: 'call_service', domain: 'light', service: 'turn_on', service_data: { brightness_pct: 40 }, target: { entity_id: fixture.entityId } },
    { type: 'call_service', domain: 'light', service: 'turn_off', target: { entity_id: fixture.entityId } },
  ])
})

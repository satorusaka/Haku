import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import WebSocket from 'ws'
import { v2StandardCapabilities } from '@haku/contracts'
import { createAdapterIngress } from '../../../apps/server/src/v1/modules/integrations/adapter-ingress.ts'
import { calendar, media, startAdapter } from '../adapter.mjs'

async function connect(t, options = {}) {
  const token = randomUUID()
  const adapter = await startAdapter({ token, providerInstanceId: randomUUID(), port: 0, host: '127.0.0.1', ...options })
  t.after(() => adapter.close())
  const generation = randomUUID()
  let rejected = 0
  const ingress = createAdapterIngress(generation, v2StandardCapabilities, count => { rejected += count })
  const socket = new WebSocket(`ws://127.0.0.1:${adapter.port}/adapter`, 'haku.adapter.v1', { headers: { authorization: 'Bearer ' + token } })
  t.after(() => socket.terminate())
  const updates = []
  const waiting = []
  socket.on('message', data => {
    const update = ingress.accept(new Uint8Array(data))
    if (update) updates.push(update)
    for (const wait of [...waiting]) wait()
  })
  const until = predicate => new Promise((resolve, reject) => {
    const seen = updates.length
    const timer = setTimeout(() => reject(new Error('The adapter did not answer.')), 2000)
    const check = () => {
      const found = updates.slice(seen).find(predicate)
      if (!found) return
      clearTimeout(timer)
      waiting.splice(waiting.indexOf(check), 1)
      resolve(found)
    }
    waiting.push(check)
  })
  let seq = 0
  const send = body => socket.send(JSON.stringify({ v: 1, generation, seq: ++seq, ...body }))
  await new Promise(resolve => socket.once('open', resolve))
  const baseline = until(update => update.type === 'observations')
  send({ type: 'hello', integrationId: randomUUID(), supportedMajors: [1] })
  const invoke = async (action, args = {}) => {
    const invocationId = randomUUID()
    const answer = until(update => update.type === 'result' && update.invocationId === invocationId)
    send({ type: 'invoke', invocationId, key: 'media.living-room', capability: media, action, args, expiresAt: new Date(Date.now() + 10_000).toISOString() })
    return (await answer).outcome
  }
  return { adapter, token, baseline: await baseline, until, invoke, rejected: () => rejected }
}

test('the fixture serves a valid player and calendar, and reports changes as observations and events', async t => {
  const { adapter, baseline, until, rejected } = await connect(t)
  assert.deepEqual(baseline.observations.map(item => [item.key, item.value]), [
    ['media.living-room', adapter.report('media.living-room')],
    ['calendar.family', { events: [] }],
  ])
  assert.equal(baseline.observations[0].value.state, 'idle')

  const started = until(update => update.type === 'event' && update.capability === media)
  adapter.play()
  const playing = (await started).value
  assert.equal(playing.state, 'playing')
  assert.equal(playing.title, 'Morning Light')
  assert.equal(playing.position, 0)
  assert.ok(Date.parse(playing.positionAt) > 0)

  const added = until(update => update.type === 'event' && update.capability === calendar)
  adapter.addEvent({ title: 'Dinner', inSeconds: 5, minutes: 60 })
  const [event] = (await added).value.events
  assert.equal(event.title, 'Dinner')
  assert.equal(Date.parse(event.end) - Date.parse(event.start), 3600_000)
  assert.equal(rejected(), 0, 'every report matches the capability schema')
})

test('the fixture answers media actions and declines those the player cannot take', async t => {
  const { invoke, until, rejected } = await connect(t)
  assert.equal(await invoke('pause'), 'declined', 'nothing is playing')
  assert.equal(await invoke('next'), 'declined')
  const played = until(update => update.type === 'observations')
  assert.equal(await invoke('play'), 'accepted')
  assert.equal((await played).observations[0].value.state, 'playing')
  const skipped = until(update => update.type === 'observations')
  assert.equal(await invoke('next'), 'accepted')
  assert.equal((await skipped).observations[0].value.title, 'Second Signal')
  assert.equal(await invoke('setVolume', { volume: 70 }), 'accepted')
  assert.equal(await invoke('pause'), 'accepted')
  assert.equal(await invoke('setVolume', { volume: 170 }), 'declined')
  assert.equal(rejected(), 0)
})

test('the playback position counts forward from when it was measured', async t => {
  let clock = Date.parse('2026-11-30T09:00:00Z')
  const { adapter } = await connect(t, { now: () => clock })
  adapter.play()
  clock += 30_000
  const report = adapter.report('media.living-room')
  assert.equal(report.position, 30)
  assert.equal(report.positionAt, '2026-11-30T09:00:30.000Z')
  adapter.pause()
  clock += 30_000
  assert.equal(adapter.report('media.living-room').position, 30, 'a paused track stays where it stopped')
})

test('the calendar drops events that are over and keeps at most 20 in the next 24 hours', async t => {
  let clock = Date.parse('2026-11-30T09:00:00Z')
  const { adapter } = await connect(t, { now: () => clock })
  for (let index = 0; index < 25; index++) adapter.addEvent({ title: 'Event ' + index, inSeconds: index * 60, minutes: 10 })
  adapter.addEvent({ title: 'Tomorrow evening', inSeconds: 30 * 3600 })
  assert.equal(adapter.report('calendar.family').events.length, 20)
  assert.equal(adapter.report('calendar.family').events[0].title, 'Event 0')
  clock += 10.5 * 60_000
  assert.equal(adapter.report('calendar.family').events[0].title, 'Event 1')
})

test('HTTP controls need the token and are off unless asked for', async t => {
  const { adapter, token, until } = await connect(t, { controls: true })
  const url = `http://127.0.0.1:${adapter.port}/fixture/media/play`
  assert.equal((await fetch(url, { method: 'PUT' })).status, 401)
  const started = until(update => update.type === 'event')
  assert.equal((await fetch(url, { method: 'PUT', headers: { authorization: 'Bearer ' + token } })).status, 204)
  assert.equal((await started).value.state, 'playing')
  const plain = await connect(t)
  assert.equal((await fetch(`http://127.0.0.1:${plain.adapter.port}/fixture/media/play`, { method: 'PUT', headers: { authorization: 'Bearer ' + plain.token } })).status, 404)
})

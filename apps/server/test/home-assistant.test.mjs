import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import test from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { WebSocketServer } from 'ws'
import { connectDatabase, migrate } from '../src/db.ts'
import { HomeAssistant } from '../src/home-assistant.ts'

const databaseUrl = process.env.HAKU_TEST_DATABASE_URL

async function waitFor(predicate) {
  for (let tries = 0; tries < 100; tries++) {
    if (await predicate()) return
    await sleep(30)
  }
  assert.fail('Timed out waiting for the simulated provider')
}

test('Home Assistant protocol discovers lights, sends explicit commands, reports loss and reconnects with stable IDs', { skip: !databaseUrl }, async (t) => {
  const root = connectDatabase(databaseUrl)
  const schema = `test_${randomUUID().replaceAll('-', '')}`
  await root.query(`CREATE SCHEMA ${schema}`)
  const scoped = new URL(databaseUrl)
  scoped.searchParams.set('options', `-c search_path=${schema}`)
  const pool = connectDatabase(scoped.href)
  const key = randomBytes(32)
  const adapter = new HomeAssistant(pool, key, () => {})
  const provider = new WebSocketServer({ host: '127.0.0.1', port: 0, path: '/api/websocket' })
  t.after(async () => {
    adapter.stop()
    for (const socket of provider.clients) socket.terminate()
    await new Promise((resolve) => provider.close(resolve))
    await pool.end()
    await root.query(`DROP SCHEMA ${schema} CASCADE`)
    await root.end()
  })
  await once(provider, 'listening')
  await migrate(pool)
  const token = 'simulated-HA-token'
  let isOn = false
  const calls = []
  const snapshot = () => ({ entity_id: 'light.kitchen', state: isOn ? 'on' : 'off', last_updated: new Date().toISOString(), attributes: { friendly_name: 'Kitchen lamp' } })
  function emitState(socket) {
    socket.send(JSON.stringify({ type: 'event', id: 1, event: { event_type: 'state_changed', data: { entity_id: 'light.kitchen', new_state: snapshot() } } }))
  }
  provider.on('connection', (socket) => {
    const send = (object) => socket.send(JSON.stringify(object))
    send({ type: 'auth_required' })
    socket.on('message', (bytes) => {
      const message = JSON.parse(bytes.toString())
      if (message.type === 'auth') { send({ type: message.access_token === token ? 'auth_ok' : 'auth_invalid' }); return }
      if (message.type === 'get_states') {
        send({ type: 'result', id: message.id, success: true, result: [snapshot(), { entity_id: 'sensor.temperature', state: '24' }] })
        return
      }
      send({ type: 'result', id: message.id, success: true, result: null })
      if (message.type === 'call_service') {
        calls.push(message)
        isOn = message.service === 'turn_on'
        emitState(socket)
      }
    })
  })
  await adapter.replace(`http://127.0.0.1:${provider.address().port}`, token)
  const lights = await adapter.resources()
  assert.deepEqual(lights.map(({ label, capability }) => ({ label, capability })), [{ label: 'Kitchen lamp', capability: 'light.v1' }])
  const [{ id }] = lights
  const { rows: [record] } = await pool.query('SELECT secret FROM haku_integration')
  assert.ok(!record.secret.includes(token))
  assert.equal(adapter.report(id).report.isOn, false)
  assert.equal(await adapter.setPower(id, true), 'confirmed')
  assert.equal(await adapter.setPower(id, false), 'confirmed')
  assert.deepEqual(calls.map(({ domain, service, target }) => ({ domain, service, target })), [
    { domain: 'light', service: 'turn_on', target: { entity_id: 'light.kitchen' } },
    { domain: 'light', service: 'turn_off', target: { entity_id: 'light.kitchen' } },
  ])
  isOn = true
  for (const socket of provider.clients) emitState(socket)
  await waitFor(() => adapter.report(id).report?.isOn === true)
  for (const socket of provider.clients) socket.terminate()
  await waitFor(() => adapter.report(id).availability === 'stale')
  await waitFor(() => adapter.report(id).availability === 'ready')
  assert.equal((await adapter.resources())[0].id, id)
  assert.equal(adapter.report(id).report.isOn, true)
  for (const socket of provider.clients) {
    socket.send(JSON.stringify({ type: 'event', id: 1, event: { event_type: 'state_changed', data: { entity_id: 'light.kitchen', new_state: null } } }))
    emitState(socket)
  }
  await waitFor(async () => (await adapter.resources())[0]?.id !== id && (await adapter.resources()).length === 1)
  assert.equal(adapter.report(id).availability, 'unavailable')
  assert.equal(await adapter.setPower(id, false), 'failed')
})

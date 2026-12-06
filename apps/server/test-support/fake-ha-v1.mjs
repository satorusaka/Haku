import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { WebSocketServer } from 'ws'

export async function fakeHomeAssistant(t, address) {
  const http = createServer((request, response) => {
    const url = new URL(request.url, 'http://fake')
    fixture.httpRequests.push({ path: url.pathname + url.search, authorization: request.headers.authorization })
    const image = fixture.images.get(url.pathname + url.search)
    if (!image || request.headers.authorization !== 'Bearer ' + fixture.credential) return response.writeHead(image ? 401 : 404).end()
    response.writeHead(200, { 'content-type': image.type }).end(image.body)
  })
  const server = new WebSocketServer({ server: http })
  t.after(async () => {
    for (const socket of server.clients) socket.terminate()
    await new Promise(resolve => server.close(resolve))
    await new Promise(resolve => http.close(resolve))
  })
  http.listen(0, address)
  await once(http, 'listening')
  const credential = 'disposable-home-assistant-key'
  const accountId = randomUUID().replaceAll('-', '')
  const entityId = 'light.fixture_front'
  const registryId = randomUUID().replaceAll('-', '')
  const original = {
    entity_id: entityId, state: 'off', last_updated: '2026-01-01T01:02:03.000001+00:00', attributes: { friendly_name: 'Fixture front light' },
  }
  const fixture = {
    accountId, credential, entityId, registryId,
    origin: 'http://' + address + ':' + http.address().port,
    images: new Map(),
    httpRequests: [],
    states: [original],
    registry: [
      { id: registryId, entity_id: entityId, disabled_by: null },
      { id: randomUUID().replaceAll('-', ''), entity_id: 'light.inaccessible', disabled_by: null },
    ],
    timeZone: 'Europe/London',
    serviceCalls: [],
    registryRequests: [],
    displayRegistry: { entities: [] },
    bulkRegistry: true,
    beforeRegistryReply: async () => {},
    serviceReply: () => ({ success: true, result: {} }),
  }
  const subscribers = new Map()
  server.on('connection', (socket, request) => {
    assert.equal(request.url, '/api/websocket')
    assert.equal(request.headers.authorization, undefined)
    let authenticated = false
    const send = message => socket.send(JSON.stringify(message))
    send({ type: 'auth_required', ha_version: '2026.10.0' })
    socket.on('close', () => { subscribers.delete(socket) })
    socket.on('message', async raw => {
      const message = JSON.parse(raw.toString())
      if (!authenticated) {
        assert.equal(message.type, 'auth')
        authenticated = message.access_token === fixture.credential
        send({ type: authenticated ? 'auth_ok' : 'auth_invalid', ha_version: '2026.10.0' })
        return
      }
      const { type, id } = message
      if (type.startsWith('config/entity_registry/')) fixture.registryRequests.push(message)
      if (type === 'config/entity_registry/get') {
        await fixture.beforeRegistryReply()
        if (socket.readyState !== socket.OPEN) return
        const entry = fixture.registry.find(item => item.entity_id === message.entity_id)
        send(entry
          ? { type: 'result', id, success: true, result: entry }
          : { type: 'result', id, success: false, error: { code: 'not_found' } })
        return
      }
      if (type === 'call_service') {
        const { id: _id, ...call } = message
        fixture.serviceCalls.push(call)
        const reply = fixture.serviceReply(call)
        if (reply) send({ type: 'result', id, ...reply })
        return
      }
      if ((type === 'config/entity_registry/list_for_display' && fixture.displayRegistry === null) ||
          (type === 'config/entity_registry/get_entries' && !fixture.bulkRegistry)) {
        send({ type: 'result', id, success: false, error: { code: 'unknown_command' } })
        return
      }
      const results = {
        'auth/current_user': { id: fixture.accountId, is_admin: false },
        get_states: fixture.states,
        'config/entity_registry/list': fixture.registry,
        'config/entity_registry/list_for_display': fixture.displayRegistry,
        'config/entity_registry/get_entries': type === 'config/entity_registry/get_entries'
          ? Object.fromEntries(fixture.registry.filter(entry => message.entity_ids.includes(entry.entity_id)).map(entry => [entry.entity_id, entry])) : null,
        get_config: { time_zone: fixture.timeZone, ...(fixture.locationName ? { location_name: fixture.locationName } : {}), ...(fixture.temperatureUnit ? { unit_system: { temperature: fixture.temperatureUnit } } : {}) },
        subscribe_events: null,
      }
      assert.ok(Object.hasOwn(results, type), 'unexpected Home Assistant request: ' + type)
      if (type === 'subscribe_events') {
        assert.ok(['state_changed', 'entity_registry_updated'].includes(message.event_type))
        const subscriptions = subscribers.get(socket) ?? new Map()
        subscriptions.set(message.event_type, { id, send })
        subscribers.set(socket, subscriptions)
      }
      send({ type: 'result', id, success: true, result: results[type] })
    })
  })
  const event = (event_type, data) => {
    for (const subscriptions of subscribers.values()) {
      const subscription = subscriptions.get(event_type)
      if (subscription) subscription.send({ id: subscription.id, type: 'event', event: { event_type, data } })
    }
  }
  return Object.assign(fixture, {
    disconnect() {
      for (const socket of server.clients) socket.terminate()
    },
    stateChange(entity, next, prior) {
      event('state_changed', { entity_id: entity, new_state: next, old_state: prior })
    },
    registryChange(entity, changes, action = 'update') {
      event('entity_registry_updated', { entity_id: entity, changes, action })
    },
  })
}

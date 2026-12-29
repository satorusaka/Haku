import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { WebSocketServer } from 'ws'

/** A Home Assistant server at `address`, for as long as `t` runs. `port` defaults to a free one. */
export async function fakeHomeAssistant(t, address, port = 0) {
  const http = createServer((request, response) => {
    const url = new URL(request.url, 'http://fake')
    if (request.method === 'POST' && (url.pathname === '/auth/token' || url.pathname === '/auth/revoke')) {
      let body = ''
      request.on('data', chunk => { body += chunk })
      request.on('end', () => oauthRequest(url.pathname, Object.fromEntries(new URLSearchParams(body)), response))
      return
    }
    const bearer = /^Bearer (.*)$/.exec(request.headers.authorization ?? '')?.[1]
    // Home Assistant's own check of a token.
    if (url.pathname === '/api/') {
      return response.writeHead(fixture.accepts(bearer) ? 200 : 401, { 'content-type': 'application/json' }).end('{"message":"API running."}')
    }
    if (url.pathname === '/manifest.json') return response.writeHead(200, { 'content-type': 'application/manifest+json' }).end('{"name":"Home Assistant","short_name":"Home Assistant"}')
    fixture.httpRequests.push({ path: url.pathname + url.search, authorization: request.headers.authorization })
    const image = fixture.images.get(url.pathname + url.search)
    // A cover opens with the connection's token, or with the player's own in its address.
    if (!image || (bearer !== fixture.credential && url.searchParams.get('token') !== fixture.playerToken)) return response.writeHead(image ? 401 : 404).end()
    response.writeHead(200, { 'content-type': image.type }).end(image.body)
  })
  const server = new WebSocketServer({ server: http, verifyClient: (_info, done) => done(!fixture.offline, 503) })
  t.after(async () => {
    for (const socket of server.clients) socket.terminate()
    await new Promise(resolve => server.close(resolve))
    await new Promise(resolve => http.close(resolve))
  })
  http.listen(port, address)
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
    /** What Home Assistant puts in a player's `entity_picture`. */
    playerToken: 'made-up-player-token',
    httpRequests: [],
    states: [original],
    registry: [
      { id: registryId, entity_id: entityId, disabled_by: null },
      { id: randomUUID().replaceAll('-', ''), entity_id: 'light.inaccessible', disabled_by: null },
    ],
    timeZone: 'Europe/London',
    serviceCalls: [],
    /** The tasks of each to-do list, by entity. */
    todo: {},
    registryRequests: [],
    displayRegistry: { entities: [] },
    bulkRegistry: true,
    beforeRegistryReply: async () => {},
    serviceReply: () => ({ success: true, result: {} }),
    /** Whether a token signs in, and what to wait for before answering it. */
    accepts: token => token === fixture.credential,
    beforeAuth: async () => {},
    /** Refuses connections while true. Disconnect the open ones too. */
    offline: false,
  }
  // Home Assistant's own sign-in (auth API): codes from /auth/authorize, refresh tokens traded for access tokens that
  // the WebSocket accepts, and revocation. A code is single-use and checked against its client ID and PKCE challenge.
  fixture.oauth = { codes: new Map(), refreshTokens: new Map(), requests: [], revoked: [], refreshes: 0 }
  fixture.issueCode = (clientId, challenge) => {
    const code = randomUUID().replaceAll('-', '')
    fixture.oauth.codes.set(code, { clientId, challenge })
    return code
  }
  function oauthRequest(path, form, response) {
    fixture.oauth.requests.push({ path, form })
    const json = (status, value) => response.writeHead(status, { 'content-type': 'application/json' }).end(value === undefined ? '' : JSON.stringify(value))
    if (path === '/auth/revoke') {
      fixture.oauth.revoked.push(form.token)
      fixture.oauth.refreshTokens.delete(form.token)
      return json(200)
    }
    if (form.grant_type === 'authorization_code') {
      const issued = fixture.oauth.codes.get(form.code)
      fixture.oauth.codes.delete(form.code)
      if (!issued || issued.clientId !== form.client_id
        || (issued.challenge && createHash('sha256').update(form.code_verifier ?? '').digest('base64url') !== issued.challenge)) {
        return json(400, { error: 'invalid_request', error_description: 'Invalid code' })
      }
      const refreshToken = randomUUID().replaceAll('-', '') + randomUUID().replaceAll('-', '')
      fixture.oauth.refreshTokens.set(refreshToken, form.client_id)
      return json(200, { access_token: fixture.credential, expires_in: 1800, refresh_token: refreshToken, token_type: 'Bearer', ha_auth_provider: 'homeassistant' })
    }
    if (form.grant_type === 'refresh_token') {
      if (fixture.oauth.refreshTokens.get(form.refresh_token) !== form.client_id) return json(400, { error: 'invalid_grant' })
      fixture.oauth.refreshes += 1
      return json(200, { access_token: fixture.credential, expires_in: 1800, token_type: 'Bearer' })
    }
    json(400, { error: 'unsupported_grant_type' })
  }
  const subscribers = new Map()
  const changes = new Map()
  /** `subscribe_entities` in Home Assistant's compressed form: times in seconds, and changes as what was added and removed. */
  const seconds = value => Date.parse(value) / 1000
  const compact = ({ state, attributes, last_changed, last_updated }) => {
    const lu = seconds(last_updated)
    const lc = last_changed === undefined ? lu : seconds(last_changed)
    return { s: state, a: attributes, c: 'context', lc, ...lu === lc ? {} : { lu } }
  }
  const difference = (before, after) => {
    const [from, to] = [compact(before), compact(after)]
    const added = Object.fromEntries(Object.entries(to.a).filter(([name, value]) => JSON.stringify(from.a[name]) !== JSON.stringify(value)))
    const removed = Object.keys(from.a).filter(name => !(name in to.a))
    return {
      '+': { ...from.s === to.s ? {} : { s: to.s }, ...from.lc === to.lc ? (to.lu === undefined ? {} : { lu: to.lu }) : { lc: to.lc }, ...Object.keys(added).length ? { a: added } : {} },
      ...removed.length ? { '-': { a: removed } } : {},
    }
  }
  server.on('connection', (socket, request) => {
    assert.equal(request.url, '/api/websocket')
    assert.equal(request.headers.authorization, undefined)
    let authenticated = false
    /** Home Assistant reads what comes after the sign-in once it has checked it. */
    let checking
    /** What changed since this connection was made: the states it lists don't include it. */
    const changedSince = new Map()
    changes.set(socket, changedSince)
    const send = message => socket.send(JSON.stringify(message))
    send({ type: 'auth_required', ha_version: '2026.10.0' })
    socket.on('close', () => { subscribers.delete(socket); changes.delete(socket) })
    socket.on('message', async raw => {
      const message = JSON.parse(raw.toString())
      if (message.type !== 'auth') await checking
      if (!authenticated) {
        // Haku sends its first questions with the sign-in, and a refused one leaves them without an answer.
        if (checking && message.type !== 'auth') return
        assert.equal(message.type, 'auth')
        checking = (async () => {
          await fixture.beforeAuth(message.access_token)
          if (socket.readyState !== socket.OPEN) return
          authenticated = fixture.accepts(message.access_token)
          send({ type: authenticated ? 'auth_ok' : 'auth_invalid', ha_version: '2026.10.0' })
        })()
        return checking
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
      if (type === 'subscribe_entities') {
        const subscriptions = subscribers.get(socket) ?? new Map()
        const last = new Map(message.entity_ids.flatMap(entity => {
          const known = changedSince.get(entity) ?? fixture.states.find(item => item.entity_id === entity)
          return known ? [[entity, known]] : []
        }))
        subscriptions.set('entities ' + id, { id, send, last, wanted: new Set(message.entity_ids) })
        subscribers.set(socket, subscriptions)
        send({ type: 'result', id, success: true, result: null })
        send({ type: 'event', id, event: { a: Object.fromEntries([...last].map(([entity, item]) => [entity, compact(item)])) } })
        return
      }
      if (type === 'todo/item/subscribe') {
        if (!fixture.todo[message.entity_id]) return send({ type: 'result', id, success: false, error: { code: 'invalid_entity_id' } })
        const subscriptions = subscribers.get(socket) ?? new Map()
        subscriptions.set('entities ' + id, { id, send, list: message.entity_id })
        subscribers.set(socket, subscriptions)
        send({ type: 'result', id, success: true, result: null })
        send({ type: 'event', id, event: { items: fixture.todo[message.entity_id] } })
        return
      }
      if (type === 'todo/item/list') {
        const items = fixture.todo[message.entity_id]
        send(items ? { type: 'result', id, success: true, result: { items } } : { type: 'result', id, success: false, error: { code: 'not_found' } })
        return
      }
      if (type === 'unsubscribe_events') {
        subscribers.get(socket)?.delete('entities ' + message.subscription)
        send({ type: 'result', id, success: true, result: null })
        return
      }
      const results = {
        'auth/current_user': { id: fixture.accountId, is_admin: false },
        get_states: fixture.states.flatMap(item => changedSince.has(item.entity_id) ? changedSince.get(item.entity_id) ?? [] : item),
        'config/entity_registry/list': fixture.registry,
        'config/entity_registry/list_for_display': fixture.displayRegistry,
        'config/entity_registry/get_entries': type === 'config/entity_registry/get_entries'
          ? Object.fromEntries(fixture.registry.filter(entry => message.entity_ids.includes(entry.entity_id)).map(entry => [entry.entity_id, entry])) : null,
        get_config: { time_zone: fixture.timeZone, ...(fixture.runState ? { state: fixture.runState } : {}), ...(fixture.locationName ? { location_name: fixture.locationName } : {}), ...(fixture.temperatureUnit ? { unit_system: { temperature: fixture.temperatureUnit } } : {}) },
        subscribe_events: null,
        'frontend/get_icons': fixture.icons ?? { resources: {} },
        'config/area_registry/list': fixture.areas ?? [],
        'config/label_registry/list': fixture.labels ?? [],
        'config/device_registry/list': fixture.devices ?? [],
        ...fixture.recorder,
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
    /** How many sessions listen for state changes now. */
    connections: () => subscribers.size,
    /** Whether a connection gets an entity's changes in the compressed form. */
    follows: entity => [...subscribers.values()].some(subscriptions => [...subscriptions.values()].some(({ wanted }) => wanted?.has(entity))),
    disconnect() {
      for (const socket of server.clients) socket.terminate()
    },
    stateChange(entity, next, prior) {
      for (const changed of changes.values()) changed.set(entity, next)
      for (const subscriptions of subscribers.values()) for (const { id, send, last, wanted } of subscriptions.values()) {
        if (!wanted?.has(entity)) continue
        const before = last.get(entity)
        if (next) last.set(entity, next)
        else last.delete(entity)
        send({ type: 'event', id, event: !next ? { r: [entity] } : before ? { c: { [entity]: difference(before, next) } } : { a: { [entity]: compact(next) } } })
      }
      event('state_changed', { entity_id: entity, new_state: next, old_state: prior })
    },
    /** Whether a connection hears each change to a list's tasks. */
    followsTasks: entity => [...subscribers.values()].some(subscriptions => [...subscriptions.values()].some(({ list }) => list === entity)),
    tasksChange(entity, items) {
      fixture.todo[entity] = items
      for (const subscriptions of subscribers.values()) for (const { id, send, list } of subscriptions.values()) if (list === entity) send({ type: 'event', id, event: { items } })
    },
    registryChange(entity, changes, action = 'update') {
      event('entity_registry_updated', { entity_id: entity, changes, action })
    },
  })
}

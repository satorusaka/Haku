import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { register } from 'node:module'
import { test } from 'node:test'
import 'fake-indexeddb/auto'

register('../../../packages/renderer-react/test/tsx-hooks.mjs', import.meta.url)

const settle = async () => { for (let turn = 0; turn < 40; turn++) await new Promise(resolve => setImmediate(resolve)) }

test('a display that can’t read its pages keeps the message up and recovers by itself after a new publish', async t => {
  const displayId = randomUUID(), pairingId = randomUUID(), revisionId = randomUUID()
  const sockets = []
  let snapshots = 0
  const json = body => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })
  const stubs = {
    window: globalThis,
    location: { href: 'https://haku.test/display', host: 'haku.test' },
    document: { querySelector: () => null },
    sessionStorage: { getItem: () => null, setItem() {} },
    addEventListener() {}, removeEventListener() {},
    WebSocket: class { constructor() { sockets.push(this) } close() {} },
    async fetch(path) {
      const url = String(path)
      if (url.includes('/handshake')) return json({ widgetFormat: 1, registryDigest: '', serverVersion: '' })
      if (url.includes('/runtime/snapshot')) { snapshots++; return json({ newer: 'than this display reads' }) }
      return json({ displayId, pairingId, displayName: 'Hall', activeRevisionId: revisionId })
    },
  }
  const restore = []
  for (const [name, value] of Object.entries(stubs)) {
    const before = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true })
    restore.push(() => before ? Object.defineProperty(globalThis, name, before) : delete globalThis[name])
  }
  const { createV1DisplayController } = await import('../src/v1-controller.ts')
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const controller = createV1DisplayController(displayId)
  t.after(() => { controller.stop(); restore.forEach(undo => undo()) })
  const modes = []
  controller.subscribe(() => modes.push(controller.getSnapshot().mode))
  const sync = async revision => {
    sockets.at(-1).onmessage({ data: JSON.stringify({ v: 1, seq: 1, type: 'sync', revisionId: revision, projectionVersion: 1 }) })
    await settle()
  }

  await controller.start()
  await settle()
  assert.equal(sockets.length, 1)
  await sync(revisionId)
  assert.equal(controller.getSnapshot().mode, 'update')

  // The first try finds the same pages: the message stays up all the way through.
  modes.length = 0
  t.mock.timers.tick(30_000)
  await settle()
  assert.equal(sockets.length, 2)
  await sync(revisionId)
  assert.equal(snapshots, 2)
  assert.deepEqual(modes.filter(mode => mode !== 'update'), [])
  assert.equal(controller.getSnapshot().mode, 'update')

  t.mock.timers.tick(30_000)
  await settle()
  await sync(null)
  assert.equal(controller.getSnapshot().mode, 'waiting')
})

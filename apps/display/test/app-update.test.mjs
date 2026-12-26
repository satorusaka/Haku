import assert from 'node:assert/strict'
import { test } from 'node:test'
import { appEntry, reloadForUpdate } from '../src/app-update.ts'

const shell = name => `<!doctype html><html><head><link rel="icon" href="/display/assets/icon.png">
  <script type="module" crossorigin src="/display/assets/${name}.js"></script></head><body></body></html>`

function browser(running, served) {
  const kept = new Map()
  const state = { served, now: 0, reloads: 0, asked: [] }
  const check = () => reloadForUpdate({
    running: running && `/display/assets/${running}.js`, now: () => state.now, reload: () => { state.reloads++ },
    storage: { getItem: key => kept.get(key) ?? null, setItem: (key, value) => void kept.set(key, value) },
    fetch: async (path, options) => {
      state.asked.push([path, options.cache])
      if (state.served instanceof Error) throw state.served
      return typeof state.served === 'number' ? new Response('', { status: state.served }) : new Response(shell(state.served))
    },
  })
  return { state, check }
}

test('the app a shell starts is its module script', () => {
  assert.equal(appEntry(shell('index-a1')), '/display/assets/index-a1.js')
  assert.equal(appEntry('<html><script src="/other.js"></script></html>'), undefined)
})

test('a display running the served app stays as it is', async () => {
  const { state, check } = browser('index-a1', 'index-a1')
  assert.equal(await check(), false)
  assert.equal(state.reloads, 0)
  assert.deepEqual(state.asked, [['/display/shell', 'no-store']])
})

test('a display running an earlier app than the server has reloads', async () => {
  const { state, check } = browser('index-a1', 'index-b2')
  assert.equal(await check(), true)
  assert.equal(state.reloads, 1)
})

test('a reload that brought the earlier app back is not repeated right away, and a newer app is not held up by it', async () => {
  const { state, check } = browser('index-a1', 'index-b2')
  await check()
  assert.equal(await check(), false)
  state.now += 10 * 60_000
  assert.equal(await check(), true)
  state.served = 'index-c3'
  assert.equal(await check(), true)
  assert.equal(state.reloads, 3)
})

test('a server that is away or answers with something else changes nothing', async () => {
  for (const served of [new TypeError('offline'), 503]) {
    const { state, check } = browser('index-a1', served)
    assert.equal(await check(), false)
    assert.equal(state.reloads, 0)
  }
  const unknown = browser(undefined, 'index-b2')
  assert.equal(await unknown.check(), false)
})

test('without storage to remember the reload, the display never reloads itself', async () => {
  const reloads = []
  const blocked = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') } }
  assert.equal(await reloadForUpdate({ running: '/a.js', storage: blocked, reload: () => reloads.push(1), now: () => 0, fetch: async () => new Response(shell('b')) }), false)
  assert.equal(reloads.length, 0)
})

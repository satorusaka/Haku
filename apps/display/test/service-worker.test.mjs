import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'

const origin = 'https://haku.test'
const image = '/api/v1/runtime/background-images/00000000-0000-4000-8000-0000000000a1/renditions/1280'

/** Runs the service worker with in-memory caches, keyed by the whole address as a browser's are. */
function serviceWorker() {
  const listeners = {}
  const stores = new Map()
  const fetched = []
  const installed = []
  let skippedWaiting = false
  const address = key => new URL(typeof key === 'string' ? key : key.url, origin).href
  const open = async name => {
    if (!stores.has(name)) stores.set(name, new Map())
    const entries = stores.get(name)
    return {
      match: async key => entries.get(address(key))?.clone(),
      put: async (key, response) => void entries.set(address(key), response),
      keys: async () => [...entries.keys()].map(url => ({ url })),
      delete: async key => entries.delete(address(key)),
      addAll: async requests => { for (const request of requests) installed.push([address(request), request.cache]) },
    }
  }
  const network = { online: true, status: 200, suffix: '' }
  vm.runInNewContext(readFileSync(new URL('../src/sw.js', import.meta.url), 'utf8'), {
    self: { addEventListener: (type, listener) => { listeners[type] = listener }, location: { origin }, skipWaiting: async () => { skippedWaiting = true } },
    caches: { open }, URL, Response,
    // Node's Request takes no relative address.
    Request: class { constructor(url, options) { this.url = url; Object.assign(this, options) } },
    fetch: async request => {
      if (!network.online) throw new TypeError('offline')
      fetched.push(request.url)
      return new Response(request.url + network.suffix, { status: network.status })
    },
  })
  return {
    fetched, network,
    async install() {
      let done
      listeners.install({ waitUntil: value => { done = value } })
      await done
      return { installed, skippedWaiting }
    },
    async load(path) {
      let answer
      listeners.fetch({ request: { url: origin + path, method: 'GET', mode: 'no-cors' }, respondWith: value => { answer = value } })
      return (await answer).text()
    },
  }
}

test('pages sharing an image at different blurs each get their own copy', async () => {
  const worker = serviceWorker()
  const sharp = `${image}?height=800`
  const blurred = `${image}?height=800&blur=20`
  assert.equal(await worker.load(sharp), origin + sharp)
  assert.equal(await worker.load(blurred), origin + blurred)
  assert.equal(await worker.load(sharp), origin + sharp)
})

test('a background image that was shown is kept for offline use', async () => {
  const worker = serviceWorker()
  const blurred = `${image}?height=800&blur=20`
  await worker.load(blurred)
  worker.network.online = false
  assert.equal(await worker.load(blurred), origin + blurred)
  assert.equal(worker.fetched.length, 1)
})

test('photos are kept for offline use, and their list is read again while Haku answers', async () => {
  const worker = serviceWorker()
  const photo = '/api/v1/runtime/photos/00000000-0000-8000-8000-0000000000a1/renditions/1280?height=800'
  const list = '/api/v1/runtime/photo-playlists/00000000-0000-4000-8000-0000000000b1?order=shuffle'
  assert.equal(await worker.load(photo), origin + photo)
  assert.equal(await worker.load(list), origin + list)
  worker.network.suffix = '#new'
  assert.equal(await worker.load(photo), origin + photo, 'a photo never changes')
  assert.equal(await worker.load(list), origin + list + '#new')
  worker.network.status = 502
  assert.equal(await worker.load(list), origin + list + '#new', 'Haku is restarting')
  worker.network.online = false
  assert.equal(await worker.load(photo), origin + photo)
  assert.equal(await worker.load(list), origin + list + '#new')
})

test('a new worker saves the shell the server has now, not one the browser kept, and takes over at once', async () => {
  const { installed, skippedWaiting } = await serviceWorker().install()
  assert.deepEqual(installed, [[origin + '/display/shell', 'reload']])
  assert.ok(skippedWaiting)
})

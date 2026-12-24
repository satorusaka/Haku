// Pictures from any public website, and saved links that have moved (HAK-614).
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { runtimeWidening, v1ExtensionManifestSchema, v1ExtensionRuntimeSchema } from '@haku/contracts'
import { startRunner } from '@haku/extension-host/host'
import { runtimeDeclarationFromManifest } from '@haku/extension-host/registry'
import { mergeGrant } from '../src/v1/modules/extensions/grants.ts'

const purpose = 'Shows the pictures in your feeds'
const manifest = runtime => v1ExtensionManifestSchema.parse({
  formatVersion: 1, id: 'example.feeds', title: 'Feeds', repository: 'example/feeds', version: '1.0.0', compatibility: { serverMajor: 1 }, widgets: [],
  connection: { settings: [
    { key: 'feeds', label: 'Feeds', type: 'addresses', maxItems: 3, addresses: { item: 'feed', guides: [{ title: 'Feed', field: 'Feed address' }] } }, { key: 'apiKey', label: 'Key', secret: true, required: false },
  ] },
  runtime: {
    module: { path: 'runtime.js', sha256: 'a'.repeat(64) }, addresses: [{ setting: 'feeds', purpose: 'Reads your feeds' }],
    network: [{ host: 'api.example.com', purpose: 'Reads' }], sendTo: { apiKey: ['api.example.com'] }, ...runtime,
  },
})
const code = `globalThis.__module = {
  refresh: async (ctx, init) => { const r = await ctx.fetch(ctx.address('feeds', 'one'), init); return { status: r.status, body: await r.text() } },
  invoke: async (ctx, url) => (await ctx.fetch(url)).status,
  catalog: async ctx => ctx.secret('apiKey') }`
const png = { status: 200, headers: { 'content-type': 'image/png' }, body: Buffer.from('png') }
const moved = (location, status = 302, headers = {}) => ({ status, headers: { location, ...headers }, body: Buffer.alloc(0) })
const addresses = { 'home.example.com': '192.168.1.20', 'nas.example.com': '192.168.1.30', 'loop.example.com': '127.0.0.1', 'gone.example.com': null }
const stops = []
after(() => { for (const stop of stops) stop() })

async function start(answers = {}, { runtime = { pictures: { purpose } }, feed = 'https://news.example.com/feed' } = {}) {
  const requests = []
  const runner = await startRunner({
    code, runtime: runtimeDeclarationFromManifest(manifest(runtime)), household: null,
    values: { feeds: JSON.stringify([{ id: 'one', label: 'News', url: feed }]), apiKey: 'top-secret' },
    resolve: async host => { const address = host in addresses ? addresses[host] : '8.8.8.8'; if (!address) throw new Error('ENOTFOUND'); return [address] },
    respond: async request => { requests.push(request); return answers[request.url] ?? png },
  })
  stops.push(() => runner.stop())
  const picture = async url => (await runner.broker.image(url, AbortSignal.timeout(5000)))?.toString()
  return { runner, requests, picture }
}
const sent = requests => requests.map(({ url }) => url)

test('the Owner approves pictures from any website', () => {
  const [without, runtime] = [{}, { pictures: { purpose } }].map(extra => v1ExtensionRuntimeSchema.parse(manifest(extra).runtime))
  assert.deepEqual(runtimeWidening(without, runtime), [{ kind: 'host', text: 'Shows pictures from any website' }])
  assert.deepEqual(runtimeWidening(runtime, runtime), [])
  assert.deepEqual(mergeGrant(runtime, without).pictures, { purpose })
  assert.deepEqual(mergeGrant(without, runtime).pictures, { purpose })
})

test('a picture may be on any website only with the permission, and the module’s own requests never', async () => {
  const { runner, requests, picture } = await start()
  assert.equal(await picture('https://cdn.example.net/a.png?w=1'), 'png')
  assert.deepEqual(requests, [{ url: 'https://cdn.example.net/a.png?w=1', method: 'GET', headers: { accept: 'image/*' }, body: undefined }])
  assert.match((await runner.call('invoke', ['https://cdn.example.net/a.png'])).error, /not one of the extension's declared hosts/)
  const none = await start({}, { runtime: {} })
  assert.equal(await none.picture('https://cdn.example.net/a.png'), undefined)
  assert.equal(none.requests.length, 0)
})

test('a picture can’t reach the home network, Haku, or carry a secret away', async () => {
  const { runner, requests, picture } = await start()
  const { value: handle } = await runner.call('catalog', [])
  for (const url of [
    'http://cdn.example.net/a.png', 'https://cdn.example.net:8443/a.png', 'https://8.8.8.8/a.png', 'https://[2001:4860:4860::8888]/a.png', 'https://me:pw@cdn.example.net/a.png',
    'https://home.example.com/a.png', 'https://loop.example.com/a.png', 'https://gone.example.com/a.png', `https://cdn.example.net/a.png?key=${handle}`, 'file:///etc/passwd', 'data:image/png;base64,AA',
  ]) assert.equal(await picture(url), undefined, url)
  assert.equal(requests.length, 0)
  assert.equal(await picture(`https://api.example.com/a.png?key=${handle}`), 'png')
  assert.equal(requests[0].url, 'https://api.example.com/a.png?key=top-secret')
})

test('a picture that moved is followed, each step checked', async () => {
  const { requests, picture } = await start({
    'https://a.example.net/1': moved('/2', 301), 'https://a.example.net/2': moved('https://b.example.net/3', 307),
    'https://a.example.net/home': moved('https://home.example.com/admin'), 'https://a.example.net/plain': moved('http://b.example.net/3'),
    'https://a.example.net/loop': moved('https://a.example.net/loop'), 'https://a.example.net/page': { ...png, headers: { 'content-type': 'text/html' } },
  })
  assert.equal(await picture('https://a.example.net/1'), 'png')
  assert.deepEqual(sent(requests.splice(0)), ['https://a.example.net/1', 'https://a.example.net/2', 'https://b.example.net/3'])
  assert.equal(await picture('https://a.example.net/home'), undefined)
  assert.equal(await picture('https://a.example.net/plain'), undefined)
  assert.equal(await picture('https://a.example.net/page'), undefined)
  assert.equal(requests.splice(0).length, 3)
  assert.equal(await picture('https://a.example.net/loop'), undefined)
  assert.equal(requests.length, 6, 'the first request and 5 more')
})

test('a saved link that moved is followed on the internet', async () => {
  const { runner, requests } = await start({ 'https://news.example.com/feed': moved('https://feeds.example.org/news', 301), 'https://feeds.example.org/news': { status: 200, headers: {}, body: Buffer.from('<rss>') } })
  assert.deepEqual((await runner.call('refresh', [{ headers: { 'if-none-match': 'x' } }])).value, { status: 200, body: '<rss>' })
  assert.deepEqual(sent(requests), ['https://news.example.com/feed', 'https://feeds.example.org/news'])
  assert.equal(requests[1].headers['if-none-match'], 'x')
  const home = await start({ 'https://news.example.com/feed': moved('https://home.example.com/admin') })
  assert.match((await home.runner.call('refresh', [])).error, /private or reserved/)
  assert.equal(home.requests.length, 1)
})

test('a saved link on the home network stays at its host, and a post isn’t repeated', async () => {
  const at = location => start({ 'http://home.example.com/feed': moved(location) }, { feed: 'http://home.example.com/feed' })
  const same = await at('/feed.xml')
  assert.equal((await same.runner.call('refresh', [])).value.status, 200)
  assert.deepEqual(sent(same.requests), ['http://home.example.com/feed', 'http://home.example.com/feed.xml'])
  for (const elsewhere of ['http://nas.example.com/', 'https://feeds.example.org/news']) assert.match((await (await at(elsewhere)).runner.call('refresh', [])).error, /another host/)
  const post = await at('/feed.xml')
  assert.equal((await post.runner.call('refresh', [{ method: 'POST', body: 'x' }])).value.status, 302)
})

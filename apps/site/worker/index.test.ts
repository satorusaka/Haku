import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { afterEach, beforeEach, test } from 'node:test'
import type { Extension } from '../src/extension-entry.ts'
import { answer, drawingsIn, entriesOf, forget, type Env } from './index.ts'

const digest = (text: string) => createHash('sha256').update(text).digest('hex')
const commit = (letter: string) => letter.repeat(40)
const widget = JSON.stringify({ key: 'satorusaka.plex.recent', kind: 'widget', layouts: [], content: { icon: 'movie' } })
const manifest = (id: string, version: string, more = {}) =>
  JSON.stringify({
    id,
    title: 'Plex <new>',
    description: 'What’s new',
    version,
    compatibility: { haku: '0.2.0' },
    widgets: [{ path: 'release/recent.widget.json', sha256: digest(widget) }],
    ...more,
  })

/** What GitHub has, by path. A path that isn't here fails. */
let github: Record<string, string>
let reads: string[]
const official = 'satorusaka/haku-extension-catalog/main/haku-catalog.json',
  community = 'satorusaka/haku-community-catalog/main/haku-community.json'
const entry = (repository: string, letter: string, text: string, version = '2.0.0') => {
  github[`${repository}/${commit(letter)}/haku-extension.json`] = text
  github[`${repository}/${commit(letter)}/release/recent.widget.json`] = widget
  return { repository, title: 'Plex', version, commit: commit(letter), manifestDigest: digest(text) }
}
const listOf = (...repositories: object[]) => JSON.stringify({ formatVersion: 1, repositories })
const communityOf = (extensions: object[], blocked: object[] = []) => JSON.stringify({ formatVersion: 1, extensions, blocked })

const plex = {
  slug: 'plex',
  group: 'Official',
  title: 'Plex',
  description: '',
  version: '1.0.0',
  haku: '0.2.0',
  repository: 'satorusaka/haku-plex',
  commit: commit('a'),
  logo: '/logos/plex.png',
  widgets: 1,
  needs: [],
  reaches: [],
} satisfies Extension
const weather = { ...plex, slug: 'open-meteo', group: 'Built in', title: 'Weather', repository: 'satorusaka/haku', commit: undefined }
const files: Record<string, string> = {
  '/catalog/index.json': JSON.stringify([weather, plex]),
  '/catalog/plex.json': '"from the build"',
  '/catalog/icons.txt': 'air {"d":1}\nmovie {"d":2}\nmovie_edit {"d":3}\n',
  '/extensions/plex': 'Plex’s page',
  '/extensions/_new': '<title>{{title}}</title>{{path}}<script>{{data}}</script>',
}
const env: Env = {
  ASSETS: {
    fetch: async request => {
      const file = files[new URL(request.url).pathname]
      return new Response(file ?? 'Not found', { status: file === undefined ? 404 : 200 })
    },
  },
}
let waiting: Promise<unknown>[]
const get = (path: string) =>
  answer(new Request('https://site.test' + path), env, { waitUntil: (promise: Promise<unknown>) => void waiting.push(promise) })
const list = async () => (await (await get('/catalog/index.json')).json()) as Extension[]

const realFetch = globalThis.fetch,
  realNow = Date.now,
  realError = console.error
beforeEach(() => {
  forget()
  ;[github, reads, waiting] = [{ [official]: listOf(), [community]: communityOf([]) }, [], []]
  console.error = () => undefined
  globalThis.fetch = async input => {
    const path = String(input).replace('https://raw.githubusercontent.com/', '')
    reads.push(path)
    return path in github ? new Response(github[path]) : new Response('', { status: 503 })
  }
})
afterEach(() => {
  ;[globalThis.fetch, Date.now, console.error] = [realFetch, realNow, realError]
})

test('an extension that has not changed comes from the build', async () => {
  github[official] = listOf({ ...entry('satorusaka/haku-plex', 'a', manifest('satorusaka.plex', '1.0.0')), version: '1.0.0' })
  assert.deepEqual((await list()).map(({ slug, version }) => [slug, version]), [['open-meteo', '1.0.0'], ['plex', '1.0.0']])
  assert.equal(await (await get('/catalog/plex.json')).text(), '"from the build"')
  assert.deepEqual(reads.sort(), [community, official])
})

test('a newer release is read from GitHub, with the icons it names', async () => {
  github[official] = listOf(entry('satorusaka/haku-plex', 'b', manifest('satorusaka.plex', '2.0.0')))
  assert.equal((await list())[1]!.version, '2.0.0')
  assert.deepEqual(await (await get('/catalog/plex.json')).json(), {
    widgets: { 'satorusaka.plex.recent': JSON.parse(widget) },
    capabilities: {},
    icons: { movie: { d: 2 } },
  })
})

test('an extension the build doesn’t have gets a page, with its text escaped', async () => {
  github[community] = communityOf([{ ...entry('someone/haku-rain', 'c', manifest('someone.rain', '1.0.0')), author: 'someone' }])
  const page = await get('/extensions/someone.rain'),
    html = await page.text()
  assert.equal(page.status, 200)
  assert.match(html, /<title>Plex &lt;new&gt; · Haku<\/title>\/extensions\/someone\.rain<script>\{"slug":"someone\.rain".*Plex \\u003cnew>/)
  assert.equal((await list()).find(({ slug }) => slug === 'someone.rain')!.author, 'someone')
})

test('blocked and removed extensions have no page', async () => {
  const listed = { ...entry('someone/haku-rain', 'c', manifest('someone.rain', '1.0.0'), '1.0.0'), author: 'someone' }
  for (const blocked of [{ repository: 'someone/haku-rain' }, { repository: 'someone/haku-rain', versions: ['1.0.0'] }]) {
    forget()
    github[community] = communityOf([listed], [blocked])
    assert.equal((await get('/extensions/someone.rain')).status, 404)
  }
  // Plex is in the build, and no longer in the catalog.
  assert.equal((await get('/extensions/plex')).status, 404)
})

test('while GitHub is down, everything stays as it was', async () => {
  delete github[official]
  assert.equal((await list())[1]!.version, '1.0.0')

  forget()
  github[official] = listOf(entry('satorusaka/haku-plex', 'b', manifest('satorusaka.plex', '2.0.0')))
  assert.equal((await list())[1]!.version, '2.0.0')
  github = {}
  Date.now = () => realNow() + 2 * 60 * 60 * 1000
  assert.equal((await list())[1]!.version, '2.0.0')
  await Promise.all(waiting)
  assert.equal((await list())[1]!.version, '2.0.0')
  // Its files can't be read, so the build's release does.
  assert.equal(await (await get('/catalog/plex.json')).text(), '"from the build"')
})

test('the catalogs are read once an hour, by nobody who is waiting', async () => {
  await list()
  await Promise.all([list(), list(), list()])
  assert.equal(reads.length, 2)
  github[official] = listOf(entry('satorusaka/haku-plex', 'b', manifest('satorusaka.plex', '2.0.0')))
  Date.now = () => realNow() + 61 * 60 * 1000
  for (const before of await Promise.all([list(), list(), list()])) assert.equal(before.length, 1)
  await Promise.all(waiting)
  // Both catalogs again, and Plex's new manifest.
  assert.equal(reads.length, 5)
  assert.equal((await list())[1]!.version, '2.0.0')
})

test('files that aren’t the ones the catalog names are refused', async () => {
  const repository = 'satorusaka/haku-plex'
  github[official] = listOf(entry(repository, 'b', manifest('satorusaka.plex', '2.0.0')))
  github[`${repository}/${commit('b')}/release/recent.widget.json`] = widget + ' '
  assert.equal(await (await get('/catalog/plex.json')).text(), '"from the build"')

  forget()
  github[`${repository}/${commit('b')}/haku-extension.json`] += ' '
  assert.equal((await list())[1]!.version, '1.0.0')
})

test('someone else’s extension can’t take the address of one of satorusaka’s', async () => {
  github[official] = listOf({ ...entry('satorusaka/haku-plex', 'a', '', '1.0.0') })
  github[community] = communityOf([
    entry('someone/haku-plex', 'c', manifest('satorusaka.plex', '9.0.0')),
    entry('someone/haku-weather', 'd', manifest('haku.open-meteo', '9.0.0')),
  ])
  assert.deepEqual((await list()).map(({ version }) => version), ['1.0.0', '1.0.0'])
})

test('a catalog’s malformed and hidden entries are left out', () => {
  const good = entry('satorusaka/haku-plex', 'a', '')
  const repositories = [good, { ...good, repository: '../x/y' }, { ...good, commit: 'main' }, { ...good, repository: 'satorusaka/haku-sample-metrics' }, null]
  assert.deepEqual(entriesOf({ repositories }), [good])
  assert.throws(() => entriesOf({}))
})

test('icons are found anywhere in the file', () => {
  const file = new TextEncoder().encode('a 1\nab 2\nab_c 3\nb 4\nzebra 5\n')
  assert.deepEqual(drawingsIn(file, ['zebra', 'ab', 'nothing', 'a', 'ab_c', 'b', 'zz', '0']), { zebra: 5, ab: 2, a: 1, ab_c: 3, b: 4 })
})

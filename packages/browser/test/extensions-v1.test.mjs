import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { extensionsV1 } from '@haku/browser/v1'

const repository = 'satorusaka/haku-sample-metrics'
const pin = { version: '1.1.0', githubId: '1001', commit: 'a'.repeat(40), manifestDigest: 'b'.repeat(64) }
const manifest = {
  formatVersion: 1, id: 'example.metrics', title: 'Sample storage metrics', repository, version: pin.version,
  compatibility: { serverMajor: 1 }, widgets: [{ path: 'storage.widget.json', sha256: 'c'.repeat(64) }],
}
const preview = {
  ...pin, repository, origin: 'official', manifest,
  widgets: [{
    key: 'example.metrics.storage', title: 'Available storage', release: pin.version,
    package: {
      formatVersion: 1, kind: 'widget', key: 'example.metrics.storage', release: pin.version, title: 'Available storage',
      inputs: { metric: { capability: 'sensor.number.v1' } }, settings: { label: { kind: 'text', label: 'Name', default: 'Storage' } },
      layouts: [{ footprint: '2x2', root: { type: 'value', value: { ref: 'metric.value' } } }],
    },
  }],
}
const installed = {
  id: randomUUID(), packageKey: manifest.id, repository, origin: 'official', githubId: pin.githubId,
  activeVersion: pin.version, previousVersion: null, testBuild: null,
}
const response = (value, status = 200, type = 'application/json') =>
  new Response(JSON.stringify(value), { status, headers: { 'content-type': type } })
const community = { enabled: false, offered: false, status: null }

test('the Extensions browser client discovers and installs only the inspected release', async t => {
  const reads = []
  const writes = []
  const signal = new AbortController().signal
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    assert.equal(options.cache, 'no-store')
    assert.equal(options.credentials, 'same-origin')
    assert.equal(options.signal, signal)
    const { pathname, searchParams } = new URL(path, 'https://haku.test')
    if (options.method === 'GET') reads.push(pathname)
    if (pathname.endsWith('/catalog')) {
      return response({ officialStatus: 'ready', community, items: [{ repository, origin: 'official', listedIn: 'official', version: pin.version, title: manifest.title, author: null, description: null }] })
    }
    if (pathname.endsWith('/catalog/release')) {
      assert.equal(searchParams.get('repository'), repository)
      assert.equal(searchParams.get('version'), pin.version)
      return response(preview)
    }
    assert.equal(pathname, '/api/v1/extensions/installed')
    if (options.method === 'POST') {
      writes.push(JSON.parse(options.body))
      const { githubId: _, ...release } = pin
      return response({ extension: installed, release: { ...release, manifest }, affectedDisplayIds: [], heldDisplayIds: [], integrationIds: [] }, 201)
    }
    const update = { policy: 'automatic', override: null, outdated: false, blocked: null, checkedAt: null, problem: null, skipped: [], candidate: null, watchUntil: null, lastEvent: null }
    return response({ items: [{ ...installed, manifest, commit: pin.commit, manifestDigest: pin.manifestDigest, update }] })
  })
  const catalog = await extensionsV1.browse(signal)
  const found = catalog.items[0]
  const inspected = await extensionsV1.preview(found.repository, found.version, signal)
  const activation = await extensionsV1.install(inspected, signal)
  assert.deepEqual(writes, [{ repository, ...pin }])
  assert.equal(activation.release.manifest.id, manifest.id)
  assert.equal(activation.extension.activeVersion, pin.version)
  assert.equal((await extensionsV1.installed(signal)).items[0].id, installed.id)
  assert.deepEqual(reads, ['/api/v1/extensions/catalog', '/api/v1/extensions/catalog/release', '/api/v1/extensions/installed'])
})

test('the browser preserves the catalog outage state and refuses mismatched release metadata', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => response({
    officialStatus: 'stale', community, items: [{ repository, origin: 'official', listedIn: 'official', version: pin.version, title: manifest.title, author: null, description: null }],
  }))
  assert.equal((await extensionsV1.browse()).officialStatus, 'stale')
  fetch.mock.mockImplementation(async () => response({ ...preview, manifest: { ...manifest, version: '1.0.0' } }))
  await assert.rejects(extensionsV1.preview(repository), { status: 426 })
  fetch.mock.mockImplementation(async () => response({
    type: 'about:blank', title: 'Conflict', status: 409, code: 'EXTENSION_RELEASE_CHANGED', requestId: randomUUID(),
  }, 409, 'application/problem+json'))
  await assert.rejects(extensionsV1.install(preview), error =>
    error.status === 409 && error.problem.code === 'EXTENSION_RELEASE_CHANGED')
})

test('the Extensions browser client manages Owner-added sources through the same-origin API', async t => {
  const source = { id: randomUUID(), repository, githubId: pin.githubId }
  const url = 'https://github.com/' + repository
  const calls = []
  t.mock.method(globalThis, 'fetch', async (path, { method, body }) => {
    calls.push([method, path, body && JSON.parse(body)])
    if (method === 'POST') return response(source, 201)
    if (method === 'DELETE') return new Response(null, { status: 204 })
    return response({ items: [source] })
  })
  assert.deepEqual(await extensionsV1.addSource(url), source)
  assert.deepEqual(await extensionsV1.sources(), { items: [source] })
  assert.equal(await extensionsV1.removeSource(source.id), undefined)
  assert.deepEqual(calls, [
    ['POST', '/api/v1/extensions/sources', { url }],
    ['GET', '/api/v1/extensions/sources', undefined],
    ['DELETE', '/api/v1/extensions/sources/' + source.id, undefined],
  ])
})

test('a test build is checked, then sent again as it was checked (HAK-600)', async t => {
  const sent = []
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    sent.push({ path, type: options.headers['Content-Type'], body: await options.body.text() })
    if (path.endsWith('/check')) {
      const { githubId: _, commit: __, origin: ___, ...release } = preview
      return response({ ...release, capabilities: [], codeNoticeSeen: true, icon: null, replaces: null, displayIds: [],
        runtimeWidening: [{ kind: 'host', text: 'Contact example.net' }] })
    }
    return response({ extension: { ...installed, githubId: null, testBuild: { file: 'metrics.haku', uploadedAt: '2026-12-24T00:00:00.000Z', computer: null } },
      release: { version: pin.version, commit: null, manifestDigest: pin.manifestDigest, manifest }, affectedDisplayIds: [], heldDisplayIds: [], integrationIds: [] }, 201)
  })
  const file = new File(['packed'], 'metrics.haku')
  const activation = await extensionsV1.installTestBuild(file, await extensionsV1.checkTestBuild(file))
  assert.equal(activation.extension.testBuild.file, 'metrics.haku')
  const type = 'application/octet-stream', base = '/api/v1/extensions/test-builds'
  assert.deepEqual(sent, [{ path: base + '/check', type, body: 'packed' },
    { path: `${base}?file=metrics.haku&manifestDigest=${pin.manifestDigest}&allowRuntime=true`, type, body: 'packed' }])
})

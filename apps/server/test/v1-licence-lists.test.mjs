import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import test from 'node:test'
import Fastify from 'fastify'
import { registerDisplayAssets, registerStudioAssets } from '../src/reference-assets.ts'

const built = ['studio-web', 'display'].every(app => existsSync(new URL(`../../${app}/dist/LIBRARY_LICENSES.md`, import.meta.url)))

test('serves the licence lists each build writes, readable in a browser', { skip: !built && 'Needs npm run build' }, async t => {
  const app = Fastify()
  t.after(() => app.close())
  await registerStudioAssets(app)
  await registerDisplayAssets(app, false)
  for (const [url, text] of [
    ['/studio/LIBRARY_LICENSES.md', '## @xyflow/react'], ['/studio/THIRD_PARTY_NOTICES.md', '# Third-party notices'],
    ['/display/LIBRARY_LICENSES.md', '## react '], ['/display/THIRD_PARTY_NOTICES.md', '# Third-party notices'],
  ]) {
    const response = await app.inject(url)
    assert.equal(response.statusCode, 200, url)
    assert.equal(response.headers['content-type'], 'text/plain; charset=utf-8', url)
    assert.ok(response.body.includes(text), url)
  }
  assert.match((await app.inject('/studio/about')).headers['content-type'], /text\/html/)
})

test('checks each page and the service worker for a newer version, and keeps the hashed files', { skip: !built && 'Needs npm run build' }, async t => {
  const app = Fastify()
  t.after(() => app.close())
  await registerStudioAssets(app)
  await registerDisplayAssets(app, false)
  for (const url of ['/studio/', '/studio/displays', '/display', '/display/', '/display/shell', '/display/sw.js']) {
    const response = await app.inject(url)
    assert.equal(response.statusCode, 200, url)
    assert.equal(response.headers['cache-control'], 'no-cache', url)
    assert.ok(response.headers.etag, url)
  }
  for (const url of ['/studio/', '/display']) {
    const script = (await app.inject(url)).body.match(/src="([^"]+\.js)"/)[1]
    assert.equal((await app.inject(script)).headers['cache-control'], 'public, max-age=31536000, immutable', script)
  }
})

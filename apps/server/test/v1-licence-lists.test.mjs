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

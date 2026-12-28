import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sdkReleasePlan } from '../scripts/release-plan.mjs'

const plan = (ref, options = {}) => sdkReleasePlan({ ref, version: '0.8.0', run: 57, released: false, newer: [], ...options })

test('a stable Haku brings the stable SDK', () => {
  assert.deepEqual(plan('refs/tags/v0.3.0'), { publish: true, version: '0.8.0', tag: 'latest' })
})

test('a candidate and main publish a preview, which a plain install never picks', () => {
  for (const ref of ['refs/tags/v0.3.0-rc.1', 'refs/heads/main']) {
    assert.deepEqual(plan(ref, { newer: ['packages/contracts/src/index.ts'] }), { publish: true, version: '0.8.0-next.57', tag: 'next' })
  }
})

test('a stable SDK can’t need a Haku that isn’t out', () => {
  const newer = ['packages/contracts/src/widgets/wire.ts']
  assert.throws(() => plan('refs/tags/haku-sdk-v0.8.0', { newer }), /needs a Haku that isn’t released.*wire\.ts/s)
  assert.throws(() => plan('refs/tags/v0.3.0', { newer }), /needs a Haku that isn’t released/, 'its Haku release failed')
  assert.deepEqual(plan('refs/tags/haku-sdk-v0.8.0'), { publish: true, version: '0.8.0', tag: 'latest' })
})

test('a Haku release without a new SDK version publishes no SDK', () => {
  for (const ref of ['refs/tags/v0.3.1', 'refs/tags/v0.3.1-rc.1']) assert.equal(plan(ref, { released: true }).publish, false)
  assert.throws(() => plan('refs/heads/main', { released: true }), /Raise version/)
  assert.equal(plan('refs/tags/haku-sdk-v0.8.0', { released: true }).publish, true, 'its own tag finishes a release that stopped halfway')
})

test('nothing else publishes', () => {
  assert.throws(() => plan('refs/tags/haku-sdk-v0.9.0'), /version is 0\.8\.0/)
  for (const ref of ['refs/heads/feature', 'refs/tags/haku-sdk-v0.8.0-next.1', 'refs/tags/v0.3']) assert.throws(() => plan(ref))
})

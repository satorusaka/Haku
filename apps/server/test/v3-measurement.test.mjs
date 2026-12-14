import assert from 'node:assert/strict'
import test from 'node:test'
import { evaluateEvidence, targetsFor } from '../dev/v3/measurement.mjs'

const revision = {
  footprint: '2x1', environment: { locale: 'en-GB', theme: 'dark', font: 'sans', keyColor: '#28C697' },
  digest: 'fixture', registryDigest: 'registry', settings: { digits: 1 }, bindings: { sensor: 'temp' },
}

test('trusted measurement requires the entire known target set and pins all layout inputs', () => {
  const targets = targetsFor(revision)
  assert.equal(new Set(targets.map(({ env, variant }) => [env.zoom, env.orientation, variant].join('/'))).size, 8)
  const reports = targets.map(({ env: { width, height } }) => ({
    status: 'ok', available: { width, height }, required: { width, height }, path: '/layouts/0/root',
  }))
  const check = (inputs = revision, source = 'renderer-and-font-hash') =>
    evaluateEvidence(inputs, targets, reports, source, 'Chrome test')
  const { issues, evidence } = check()
  assert.deepEqual(issues, [])
  for (const delta of [
    { registryDigest: 'changed' }, { digest: 'different' }, { settings: { digits: 2 } },
    { bindings: { sensor: 'zero' } }, { environment: { locale: 'ja-JP' } },
  ]) {
    assert.notEqual(check({ ...revision, ...delta }).evidence.inputDigest, evidence.inputDigest)
  }
  assert.notEqual(check(revision, 'new fonts').evidence.inputDigest, evidence.inputDigest)
  reports[0].available.width = 0
  assert.throws(check, /Mismatched measurement target/)
  reports[0].available.width = targets[0].env.width
  reports[0].status = 'REQUIRED_OVERFLOW'
  reports[0].required.width = 300
  assert.equal(check().issues[0].code, 'REQUIRED_OVERFLOW')
  assert.match(check().issues[0].hint, /portrait 75% interactive/)
  reports[0].required.width = NaN
  assert.throws(check, /Invalid bounds/)
  reports.pop()
  assert.throws(check, /Incomplete measurements/)
})

test('measurement evidence carries per-scene and aggregate declared scene cost', async () => {
  const { default: activity } = await import('../../../examples/widget-v3/activity.ts')
  const { default: blind } = await import('../../../examples/widget-v3/blind.ts')
  const { declaredGraphics } = await import('../dev/v3/measurement.mjs')
  const wide = declaredGraphics({ manifest: activity, footprint: '4x2' })
  assert.deepEqual(wide.scenes.map(scene => scene.path), ['/layouts/1/root/children/0'])
  assert.equal(wide.scenes[0].cost.expandedMarks, 9)
  assert.deepEqual(wide.total, wide.scenes[0].cost)
  // The Blind's slats are charged at their literal maximum, not at what one tile happens to draw.
  const tile = declaredGraphics({ manifest: blind, footprint: '2x2' })
  assert.equal(tile.scenes[0].path, '/layouts/0/root/style')
  assert.ok(tile.total.expandedMarks >= 120)
  assert.deepEqual(declaredGraphics({ manifest: blind, footprint: '9x9' }), { scenes: [], total: null })
})

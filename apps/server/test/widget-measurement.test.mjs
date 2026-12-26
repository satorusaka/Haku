import assert from 'node:assert/strict'
import test from 'node:test'
import { evaluateEvidence, targetsFor } from '../dev/widgets/measurement.mjs'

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
  const { default: activity } = await import('../../../examples/widgets/activity.ts')
  const { default: blind } = await import('../../../examples/widgets/blind.ts')
  const { declaredGraphics } = await import('../dev/widgets/measurement.mjs')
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

test('measurement evidence charges each chart at its negotiated items plus the host chrome limits', async () => {
  const { declaredGraphics } = await import('../dev/widgets/measurement.mjs')
  const marks = {}
  for (const [name, footprint] of [['trend', '4x2'], ['trend', '2x2'], ['compare', '4x2'], ['energy', '4x2'], ['door', '4x1'], ['contributions', '4x2']]) {
    const { default: manifest } = await import(`../../../examples/widgets/${name}.ts`)
    const { scenes: [chart], total } = declaredGraphics({ manifest, footprint })
    assert.equal(chart.chart, true)
    assert.deepEqual(total, chart.cost)
    marks[name + footprint] = [chart.cost.expandedMarks, chart.cost.expandedSegments]
  }
  // Trend: area and line at 72 items (the area closes each run, so 144 segments), a labelled rule (2), the line's end dot
  // and halo (2, HAK-485), 48 unknown spans, and 48 axis marks at 4x2; Compare has an end dot on each of its two lines.
  // Energy (HAK-485): 25 capsule bars and 25 future dots, a mean rule and a current-hour pill on an x axis only.
  // Door: 12 intervals, 50 lane and cutoff marks, 48 unknown spans and 16 time labels.
  assert.deepEqual(marks, { trend4x2: [102, 216], trend2x2: [54, 216], compare4x2: [106, 144], energy4x2: [117, 0], door4x1: [126, 0], contributions4x2: [371, 0] })
})

test('a page layout is measured at the smallest shapes of each class it shows, and slot choices pin the evidence', () => {
  const page = { ...revision, footprint: 'page', bindings: {}, complications: { top: { key: 'demo.date', release: '1.0.0' } },
    manifest: { layouts: [{ footprint: 'page', root: { type: 'slot', slot: 'top' } }] } }
  const shapes = targets => [...new Set(targets.map(({ env }) => [env.pageSize, env.orientation, env.width + 'x' + env.height, env.zoom].join(' ')))].sort()
  // One layout without a size shows at every class, so only compact's shapes are measured: the others have more room.
  const targets = targetsFor(page)
  assert.deepEqual(shapes(targets), [
    'compact landscape 590x384 100', 'compact landscape 640x480 100', 'compact landscape 844x390 100', 'compact portrait 384x590 100', 'compact portrait 390x844 100', 'compact portrait 480x640 100',
  ])
  assert.equal(targets.length, 12)
  // A regular layout of its own is measured at regular's shapes too.
  const classes = { ...page, manifest: { ...page.manifest, layouts: [
    { ...page.manifest.layouts[0], size: 'compact' }, { ...page.manifest.layouts[0], size: 'regular', orientation: 'landscape' }] } }
  assert.deepEqual(shapes(targetsFor(classes)), [
    'compact landscape 590x384 100', 'compact landscape 640x480 100', 'compact landscape 844x390 100', 'compact portrait 384x590 100', 'compact portrait 390x844 100', 'compact portrait 480x640 100',
    'regular landscape 1067x600 100', 'regular landscape 800x600 100',
  ])
  const reports = targets.map(({ env: { width, height } }) => ({ status: 'ok', available: { width, height }, required: { width, height }, path: '/layouts/1/root' }))
  const digest = inputs => evaluateEvidence(inputs, targets, reports, 'renderer', 'Chrome test').evidence.inputDigest
  assert.notEqual(digest(page), digest({ ...page, complications: { top: { key: 'demo.sunset', release: '1.0.0' } } }))
  // Scene text under 12 px at a class's smallest shape fails the page.
  const sceneText = targets.map((_, index) => index === 1 ? { path: '/layouts/0/root', px: 9.4 } : { path: '/layouts/0/root', px: 40 })
  const { issues } = evaluateEvidence(page, targets, reports, 'renderer', 'Chrome test', { scenes: [], renderMs: 1, sceneText })
  assert.deepEqual(issues.map(issue => [issue.code, issue.actual]), [['SCENE_TEXT_SMALL', '9.4 px']])
})

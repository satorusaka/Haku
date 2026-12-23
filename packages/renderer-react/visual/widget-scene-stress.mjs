// Scene stress and hostile-input proof (HAK-225). Budget-sized scenes must render within the envelope; scenes that skip
// validation must fail their own tile, quickly, without NaN geometry or breaking the page or the tiles beside them.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { build } from 'vite'
import { historyCapabilityKind, measureChartCost, measureSceneCost, sceneDevelopmentEnvelope as envelope, validateManifest } from '@haku/contracts/widgets'
import { add, chart, circle, div, fit, sceneText, sub, group, historyInput, line, mul, path, plot, rect, repeat, rotate, scene, sceneSize, verticalFade, widget, windowTime, zeroBased } from 'haku-sdk/widgets'
import { clock, fixtures } from '../../../apps/server/dev/widgets/history-fixtures-bridge.mjs'
import { worstCaseHistory } from '../../../apps/server/dev/widgets/history-fixtures.mjs'
import { registry } from '../../../apps/server/dev/widgets/fixtures.mjs'
import contributions from '../../../examples/widgets/contributions.ts'

const tile = (key, drawing) => widget('stress.' + key, '1.0.0', key, [], { '4x4': { padding: 0, root: drawing } })
const equivalent = 'Stress'
const linear = Object.fromEntries(Array.from({ length: 3 }, (_, i) => ['g' + i, { type: 'linear', from: [0, 0], to: [1, 1],
  stops: Array.from({ length: envelope.gradientStops }, (_, s) => [s / (envelope.gradientStops - 1), s % 2 ? 'accent' : 'primary']) }]))
const stress = {
  ticks400: scene([100, 100], [repeat(400, i => rotate(mul(i, .9), 50, 50, line(50, 2, 50, 8, .4, 'accent')))], { equivalent }),
  grid1200: scene([100, 100], [repeat(30, row => repeat(39, column => rect(mul(column, 2.5), mul(row, 3.3), 2, 2.8, 'accent')))], { equivalent }),
  path400: scene([100, 100], [path([['M', 0, 50], ...Array.from({ length: envelope.pathCommands - 1 }, (_, i) =>
    ['L', i / 4, 50 + 40 * Math.sin(i / 6)])], { stroke: .5, paint: 'accent' })], { equivalent }),
  fill400: scene('fill', [repeat({ count: add(div(sceneSize.height, 2), 1), max: envelope.repeat },
    i => rect(0, mul(i, 2), sceneSize.width, 1, 'levelStrong'))], { equivalent }),
  // 400 text runs (the repeat limit; 3200 of the 6400 segments) laid out as a numeral grid: the measured cost of scene text.
  text400: scene([100, 100], [repeat(20, row => repeat(20, column => sceneText([add(mul(column, 5), 2.5), add(mul(row, 5), 2.5)],
    add(mul(row, 20), column), 2.4, 'accent', { weight: 'medium' })))], { equivalent }),
  // Definitions charge one per paint plus one per stop, so three full 16-stop gradients fill the budget; 32 marks use them.
  gradients: scene([100, 100], Array.from({ length: 32 }, (_, i) => circle([10 + (i % 8) * 11.5, 15 + Math.floor(i / 8) * 23], 5, 'g' + (i % 3))), { equivalent, paints: linear }),
}
const manifests = Object.entries(stress).map(([key, drawing]) => tile(key, drawing))
for (const manifest of manifests) assert.deepEqual(validateManifest(manifest), [], manifest.key)

// Hostile artifacts: never validated, as if a host bug or a tampered file let them through.
const nested = depth => depth ? { type: 'group', children: [nested(depth - 1)] } : { type: 'rect', x: 0, y: 0, width: 10, height: 10, fill: 'accent' }
const raw = (key, marks, extra = {}) => ({ ...tile(key, { type: 'scene', size: [100, 100], equivalent, marks, ...extra }) })
const hostile = {
  cubeOfRepeats: raw('cubeOfRepeats', [{ type: 'repeat', count: 400, body: { type: 'repeat', count: 400, body: { type: 'repeat', count: 400,
    body: { type: 'rect', x: 0, y: 0, width: 1, height: 1, fill: 'accent' } } } }]),
  hugeRepeat: raw('hugeRepeat', [{ type: 'repeat', count: 1e9, body: { type: 'rect', x: 0, y: 0, width: 1, height: 1, fill: 'accent' } }]),
  deepGroups: raw('deepGroups', [nested(1000)]),
  // Well-typed but out-of-domain numbers: the budget allows the scene, so each bad mark must drop out on its own.
  badNumbers: raw('badNumbers', [
    { type: 'circle', center: [50, 50], radius: -5, fill: 'accent' },
    { type: 'arc', center: [50, 50], radius: 20, start: 0, sweep: 1e9, stroke: 2, paint: 'accent' },
    { type: 'line', from: [0, 0], to: [1e300, 5], stroke: 1, paint: 'accent' },
    { type: 'rect', x: 10, y: 10, width: 20, height: 20, fill: 'accent' },
  ]),
  // Wrongly typed values cannot be judged, so the tile fails closed.
  wrongTypes: raw('wrongTypes', [{ type: 'rect', x: 'abc', y: 0, width: 10, height: 10, fill: 'accent' }]),
  unknownMark: raw('unknownMark', [{ type: 'teapot' }, { type: 'group' }]),
}

// Charts at the negotiated caps (HAK-232): every item allowed, 47 gaps, breaks throughout, with axes and legend.
const worst = worstCaseHistory(clock)
const sampleIn = historyInput('a', 'history.sample.v1', { window: '24h', resolution: 'raw', maxItems: 400 })
const deltaIn = historyInput('a', 'history.delta.v1', { window: '7d', resolution: 'hour', maxItems: 168 })
const stateIn = historyInput('a', 'history.state.v1', { window: '24h', resolution: 'raw', maxItems: 200 })
const chartTile = (key, input, root) => widget('stress.' + key, '1.0.0', key, [input], { '4x4': root })
const charts = {
  sample400: [chartTile('sample400', sampleIn, chart({ sources: { a: sampleIn.series }, scales: { x: windowTime(), y: fit('°C') }, axes: ['x', 'y'],
    legend: 'latest', summary: 'extrema', paints: { wash: verticalFade('accent', 0.4, 0) } },
    plot.area('a', 'at', 'value', { paint: 'wash', baseline: 'plotMin', gaps: 'break' }), plot.line('a', 'at', 'value', { paint: 'accent', gaps: 'break' }),
    plot.point('a', 'at', 'value', { paint: 'primary' }), plot.rule(22, 'secondary', '22 °C'))), worst.sample],
  delta168: [chartTile('delta168', deltaIn, chart({ sources: { a: deltaIn.series }, scales: { x: windowTime(), y: zeroBased('kWh') }, axes: ['x', 'y'], summary: 'sum' },
    plot.bar('a', { x: 'start', x2: 'end', y: 'delta', baseline: 0, paint: 'accent', emphasis: 'current' }))), worst.delta],
  state200: [chartTile('state200', stateIn, chart({ sources: { a: stateIn.series }, scales: { x: windowTime() }, axes: ['x'], summary: 'transitions' },
    plot.interval('a', { x: 'start', x2: 'end', where: { field: 'state', equals: 'open' }, openEnd: 'asOf', paint: 'accent' }))), worst.state],
}
const resourceOf = (capability, report) => ({ id: 'a', label: 'Stress', capability, availability: 'ready', report, actions: [], policies: {}, complete: true })
for (const [manifest] of Object.values(charts)) assert.deepEqual(validateManifest(manifest), [], manifest.key)
// Malformed or oversized reports, each beside a healthy chart: they fail their own tile only.
const hostileCharts = {
  overCap: [charts.sample400[0], { ...worst.sample, maxItems: 400, samples: [...worst.sample.samples, worst.sample.samples.at(-1)] }],
  overRequest: [chartTile('overRequest', historyInput('a', 'history.sample.v1', { window: '24h', resolution: 'raw', maxItems: 100 }),
    charts.sample400[0].layouts[0].root), worst.sample],
  reversedSpan: [charts.state200[0], { ...worst.state, intervals: [{ ...worst.state.intervals[0], end: worst.state.intervals[0].start, start: worst.state.intervals[1].start }, ...worst.state.intervals.slice(1)] }],
  wrongType: [charts.sample400[0], { ...worst.sample, samples: worst.sample.samples.map((s, i) => i === 7 ? { ...s, value: 'hot' } : s) }],
  wrongKind: [charts.sample400[0], worst.state],
}

const entry = 'packages/renderer-react/visual/widget-stress-entry.mjs'
const result = await build({ configFile: false, envFile: false, logLevel: 'error', define: { 'process.env.NODE_ENV': '"production"' },
  build: { write: false, lib: { entry, name: 'StressProof', formats: ['iife'] } } })
const files = [result].flat().flatMap(item => item.output)
const browser = await chromium.launch({ channel: 'chrome' })
const evidence = { browser: browser.version(), envelope, scenes: {} }
try {
  const page = await browser.newPage({ serviceWorkers: 'block', deviceScaleFactor: 1 })
  const errors = []
  page.on('pageerror', error => errors.push(String(error)))
  await page.route('**/*', route => route.abort())
  await page.addStyleTag({ content: files.find(x => x.fileName.endsWith('.css')).source })
  await page.addScriptTag({ content: files.find(x => x.type === 'chunk').code })
  const env = { width: 316, height: 316, zoom: 100, theme: 'dark' }
  const props = manifest => ({ manifest, resources: {}, footprint: '4x4', env })
  // Median of five mounts per scene; timings are recorded as evidence, not asserted, except a generous hang guard.
  for (const manifest of manifests) {
    const runs = []
    for (let i = 0; i < 5; i++) runs.push(await page.evaluate(json => window.mountMany(json), JSON.stringify([props(manifest)])))
    const [{ tiles: [drawn] }] = runs
    const median = runs.map(run => run.renderMs).sort((a, b) => a - b)[2]
    assert.equal(drawn.report.status, 'ok', manifest.key)
    assert.equal(drawn.nonFinite, false, manifest.key)
    assert.ok(drawn.elements > 0 && median < 2000, manifest.key + ' ' + median)
    evidence.scenes[manifest.key] = { declared: measureSceneCost(manifest.layouts[0].root), elements: drawn.elements, renderMs: Math.round(median * 10) / 10 }
  }
  // Every hostile tile renders beside a healthy one; each fails alone and quickly.
  const healthy = manifests[0]
  for (const [key, manifest] of Object.entries(hostile)) {
    const started = Date.now()
    const { tiles: [bad, good] } = await page.evaluate(json => window.mountMany(json), JSON.stringify([props(manifest), props(healthy)]))
    const elapsed = Date.now() - started
    assert.ok(elapsed < 3000, key + ' took ' + elapsed + 'ms')
    assert.equal(good.report.status, 'ok', key + ' broke its neighbour')
    assert.equal(bad.nonFinite, false, key)
    if (key === 'badNumbers') {
      // Invalid marks drop out one by one; the valid rect and the clamped-out arc leave no NaN behind.
      assert.equal(bad.report.status, 'ok')
      assert.ok(bad.elements >= 1)
    } else assert.equal(bad.report.status, 'RENDER_FAILED', key)
    evidence.scenes[key] = { hostile: true, status: bad.report.status, elements: bad.elements, ms: elapsed }
  }
  // Charts at their caps: each draws within what it declared, with finite geometry and no overflow.
  const capabilityOf = manifest => Object.values(manifest.inputs)[0].capability
  const contributionDays = fixtures.find(f => f.id === 'contributions')
  const chartCases = { ...Object.fromEntries(Object.entries(charts).map(([key, [manifest, report]]) => [key, [manifest, { a: resourceOf(capabilityOf(manifest), report) }]])),
    contributions371: [contributions, { git: { ...contributionDays, id: 'git' } }] }
  const chartProps = (manifest, resources) => ({ manifest, resources, registry, footprint: manifest.layouts[0].footprint, env: { ...env, now: Date.parse(clock), timeZone: 'Asia/Singapore', locale: 'en-GB' } })
  for (const [key, [manifest, resources]] of Object.entries(chartCases)) {
    const declared = measureChartCost(manifest.layouts[0].root, ref => {
      const input = manifest.inputs[ref.split('.')[0]]
      return input.history ? { items: input.history.maxItems, history: historyCapabilityKind[input.capability] } : { items: 371 }
    })
    const runs = []
    for (let i = 0; i < 5; i++) runs.push(await page.evaluate(json => window.mountMany(json), JSON.stringify([chartProps(manifest, resources)])))
    const [{ tiles: [drawn] }] = runs
    const median = runs.map(run => run.settledMs).sort((a, b) => a - b)[2]
    assert.ok(drawn.report, key + ' ' + JSON.stringify(drawn).slice(0, 300) + ' ' + errors.join(' ').slice(0, 600))
    assert.equal(drawn.report.status, 'ok', key)
    assert.equal(drawn.nonFinite, false, key)
    assert.equal(drawn.failed, null, key)
    assert.ok(drawn.chart.marks > 0 && drawn.chart.marks <= declared.expandedMarks, key + ' drew ' + drawn.chart.marks + ' of ' + declared.expandedMarks + ' marks')
    assert.ok(drawn.chart.segments <= declared.expandedSegments + declared.expandedMarks, key + ' drew ' + drawn.chart.segments + ' path commands')
    assert.ok(median < 2000, key + ' ' + median)
    evidence.scenes[key] = { chart: true, declared, drawn: drawn.chart, elements: drawn.elements, settledMs: Math.round(median * 10) / 10 }
  }
  const expectedFailure = { overCap: 'HISTORY_CAP', overRequest: 'HISTORY_CAP', reversedSpan: 'HISTORY_SPAN', wrongType: 'HISTORY_VALUE', wrongKind: 'HISTORY_KIND' }
  const healthyChart = chartProps(charts.sample400[0], { a: resourceOf('history.sample.v1', worst.sample) })
  for (const [key, [manifest, report]] of Object.entries(hostileCharts)) {
    const started = Date.now()
    const { tiles: [bad, good] } = await page.evaluate(json => window.mountMany(json),
      JSON.stringify([chartProps(manifest, { a: resourceOf(capabilityOf(manifest), report) }), healthyChart]))
    const elapsed = Date.now() - started
    assert.ok(elapsed < 3000, key + ' took ' + elapsed + 'ms')
    assert.equal(good.report.status, 'ok', key + ' broke its neighbour')
    assert.equal(bad.nonFinite, false, key)
    assert.equal(bad.report.status, 'RENDER_FAILED', key)
    assert.equal(bad.failed, expectedFailure[key], key)
    evidence.scenes[key] = { chart: true, hostile: true, status: bad.report.status, reason: bad.failed, ms: elapsed }
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
mkdirSync('examples/widgets/dist/evidence', { recursive: true })
writeFileSync('examples/widgets/dist/evidence/scene-stress.json', JSON.stringify(evidence, null, 2))
for (const [key, value] of Object.entries(evidence.scenes)) console.log(key.padEnd(16), JSON.stringify(value.hostile ? value
  : value.chart ? { marks: value.drawn.marks + '/' + value.declared.expandedMarks, segments: value.drawn.segments + '/' + value.declared.expandedSegments, labels: value.drawn.labels, elements: value.elements, settledMs: value.settledMs }
  : { elements: value.elements, renderMs: value.renderMs, marks: value.declared.expandedMarks }))
console.log('scene stress and hostile-input proofs passed')

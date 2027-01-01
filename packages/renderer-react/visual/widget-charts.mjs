// Chart geometry proof in Chrome (HAK-229). The doc 17 reference charts render against the lab history fixtures: every
// shape is finite, lines break at the outage, unknown energy leaves a gap, the open door ends at the cutoff, and bad or
// mismatched reports fail their own tile.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { build } from 'vite'
import { validateManifest } from '@haku/contracts/widgets'
import { bleed, chart, fit, modify, historyInput, plot, verticalFade, widget, windowTime, zeroBased } from 'haku-sdk/widgets'
import { clock, fixtures } from '../../../apps/server/dev/widgets/history-fixtures-bridge.mjs'

const six = { window: '6h', resolution: 'raw', maxItems: 72 }
const indoor = historyInput('indoor', 'history.sample.v1', six)
const outdoor = historyInput('outdoor', 'history.sample.v1', { ...six, maxItems: 40 })
const meter = historyInput('meter', 'history.delta.v1', { window: '24h', resolution: 'hour', maxItems: 26 })
const door = historyInput('door', 'history.state.v1', { window: '6h', resolution: 'raw', maxItems: 12 })
const charts = {
  temperature: ['2x2', [indoor], chart({ sources: { a: indoor.series }, scales: { x: windowTime(), y: fit('°C') },
    paints: { wash: verticalFade('accent', 0.5, 0) }, summary: 'extrema' },
    plot.area('a', 'at', 'value', { paint: 'wash', baseline: 'plotMin', gaps: 'break' }),
    plot.line('a', 'at', 'value', { paint: 'accent', gaps: 'break' }), plot.rule(24, 'secondary', '24 °C'))],
  comparison: ['4x2', [indoor, outdoor], chart({ sources: { inside: indoor.series, outside: outdoor.series }, scales: { x: windowTime(), y: fit('°C') },
    axes: ['x', 'y'], legend: 'latest', summary: 'compare' },
    plot.line('inside', 'at', 'value', { paint: 'accent', gaps: 'break' }),
    plot.line('outside', 'at', 'value', { paint: 'secondary', pattern: 'dash', gaps: 'break' }))],
  energy: ['4x2', [meter], chart({ sources: { e: meter.series }, scales: { x: windowTime(), y: zeroBased('kWh') }, axes: ['x'], summary: 'sum' },
    plot.bar('e', { x: 'start', x2: 'end', y: 'delta', baseline: 0, paint: 'accent', emphasis: 'current' }))],
  door: ['4x1', [door], chart({ sources: { d: door.series }, scales: { x: windowTime() }, summary: 'transitions' },
    plot.interval('d', { x: 'start', x2: 'end', where: { field: 'state', equals: 'open' }, openEnd: 'asOf', paint: 'accent' }))],
}
const byId = Object.fromEntries(fixtures.map(f => [f.id, f]))
const bind = (inputs, ids) => Object.fromEntries(inputs.map((input, i) => [input.alias, { ...byId[ids[i]], id: input.alias }]))
const bindings = { temperature: ['indoor-history'], comparison: ['indoor-history', 'outdoor-history'], energy: ['energy-history'], door: ['door-history'] }

const entry = 'packages/renderer-react/visual/widget-chart-entry.mjs'
const result = await build({ configFile: false, envFile: false, logLevel: 'error', define: { 'process.env.NODE_ENV': '"production"' },
  build: { write: false, lib: { entry, name: 'ChartProof', formats: ['iife'] } } })
const files = [result].flat().flatMap(item => item.output)
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ serviceWorkers: 'block', deviceScaleFactor: 1 })
  const errors = []
  page.on('pageerror', error => errors.push(String(error)))
  await page.route('**/*', route => route.abort())
  await page.addStyleTag({ content: files.find(x => x.fileName.endsWith('.css')).source })
  await page.addScriptTag({ content: files.find(x => x.type === 'chunk').code })
  const now = Date.parse(clock)
  const size = { '2x2': [316, 316], '4x2': [648, 316], '4x1': [648, 150] }
  const mount = (key, resources, zoom = 100) => {
    const [footprint, inputs, root] = charts[key]
    const manifest = widget('proof.' + key, '1.0.0', key, inputs, { [footprint]: root })
    assert.deepEqual(validateManifest(manifest), [], key)
    const [width, height] = size[footprint]
    return page.evaluate(json => window.mountChart(json), JSON.stringify({ manifest, footprint, resources,
      env: { width: width * zoom / 100, height: height * zoom / 100, zoom, theme: 'dark', now, timeZone: 'Asia/Singapore' } }))
  }
  const drawn = {}
  for (const zoom of [100, 75]) for (const key of Object.keys(charts)) {
    const out = await mount(key, bind(charts[key][1], bindings[key]), zoom)
    assert.equal(out.report?.status, 'ok', key + ' ' + JSON.stringify(out.report))
    assert.equal(out.nonFinite, false, key)
    assert.ok(out.box[0] > 100 && out.box[1] > 40, key + ' fills its tile ' + out.box)
    // Axis labels never collide or leave the tile, at either zoom; required text fits.
    assert.equal(out.overflow, false, key + ' overflow at ' + zoom)
    for (const axis of ['x', 'y']) {
      const ticks = out.ticks[axis]
      ticks.forEach((tick, i) => {
        if (i && axis === 'x') assert.ok(tick.left >= ticks[i - 1].right, `${key} ${zoom}% x labels collide: ${ticks[i - 1].text} / ${tick.text}`)
        if (i && axis === 'y') assert.ok(tick.bottom <= ticks[i - 1].top + 0.5, `${key} ${zoom}% y labels collide`)
      })
    }
    assert.ok(out.description && /last (6|24) hours/.test(out.description), key + ' ' + out.description)
    if (zoom === 100) drawn[key] = out
  }
  // Temperature: the area and line each split at the 40-minute outage; the 24 °C rule is in view; domain fits 20.4–24.1.
  const temperature = drawn.temperature
  assert.equal(temperature.domain, '20 25')
  assert.deepEqual(temperature.shapes.filter(s => s.mark === 1).map(s => s.kind), ['path', 'path'])
  assert.deepEqual(temperature.shapes.filter(s => s.mark === 0).map(s => s.tag), ['path', 'path'])
  assert.match(temperature.shapes[0].fill, /^url\(#/)
  assert.equal(temperature.shapes.find(s => s.kind === 'rule').offScale, null)
  // Words: the description is outside the SVG; the legend and threshold keep their text.
  assert.equal(drawn.temperature.description, 'Living room, last 6 hours, latest 22.8°C, low 20.4°C, high 24.1°C, 40 minutes unknown.')
  assert.equal(drawn.door.description, 'Front door, last 6 hours, 2 confirmed openings, still open at 10:09, one hour unknown.')
  assert.match(drawn.energy.description, /^Energy, last 24 hours, 16\.7 kWh known, current period partial, one hour unknown\.$/)
  assert.deepEqual(drawn.comparison.legend, ['Inside 22.8 °C', 'Outside 26.5 °C'])
  assert.deepEqual(drawn.temperature.ruleLabels, ['24 °C'])
  assert.ok(drawn.comparison.ticks.x.length >= 3 && drawn.comparison.ticks.y.at(-1).text.endsWith('°C'))
  assert.ok(drawn.comparison.ticks.x.every(t => /^\d\d:\d\d$|^\w{3} \d+$/.test(t.text)), drawn.comparison.ticks.x.map(t => t.text).join(' '))
  // Comparison: one shared domain; the dashed outside line stops an hour early instead of running to now.
  assert.equal(drawn.comparison.shapes.filter(s => s.mark === 1)[0].dash, '6 4')
  const outsideEnd = Number(drawn.comparison.shapes.filter(s => s.mark === 1).at(-1).d.match(/-?[\d.]+/g).at(-2))
  assert.ok(outsideEnd < drawn.comparison.plot[2] * 5 / 6 + 1, 'outside history ends at its last reading ' + outsideEnd)
  // Energy: 24 hourly bars less the reset hour, only the last one marked current.
  const bars = drawn.energy.shapes.filter(s => s.kind === 'rect')
  assert.equal(bars.length, 24)
  assert.equal(bars.map(s => s.current).lastIndexOf(true), 23)
  assert.equal(bars.filter(s => s.current).length, 1)
  assert.equal(drawn.energy.shapes.filter(s => s.kind === 'unknown').length, 1, 'the reset hour is drawn as unknown')
  // Door: two openings and the open-ended one, which reaches the right edge at the cutoff.
  const spans = drawn.door.shapes.filter(s => s.kind === 'rect')
  assert.equal(spans.length, 3)
  assert.equal(spans.filter(s => s.openEnd).length, 1)
  assert.equal(drawn.door.shapes[0].kind, 'unknown')
  assert.ok(drawn.door.shapes.filter(s => s.kind === 'track').length >= 2, 'the lane steps around the unknown hour')
  assert.equal(drawn.comparison.shapes.filter(s => s.kind === 'unknown').length, 0, 'overlaid series do not shade one series\' outage')
  const last = spans.at(-1)
  assert.ok(Math.abs(last.x + last.width - drawn.door.plot[2]) < 1, 'the open span reaches the cutoff at the plot edge')

  // Without padding the highest and lowest readings sit on the plot's edges, and the line keeps its full stroke there.
  charts.edges = ['4x2', [indoor], chart({ sources: { a: indoor.series }, scales: { x: windowTime(), y: fit('°C', { padding: 'none' }) }, axes: ['x'], summary: 'extrema' },
    plot.line('a', 'at', 'value', { paint: 'accent', gaps: 'break' }))]
  for (const zoom of [100, 75]) {
    const [footprint, inputs, root] = charts.edges
    const manifest = widget('proof.edges', '1.0.0', 'edges', inputs, { [footprint]: root })
    const [width, height] = size[footprint]
    await page.evaluate(json => window.mountChart(json, true), JSON.stringify({ manifest, footprint, resources: bind(inputs, ['indoor-history']),
      env: { width: width * zoom / 100, height: height * zoom / 100, zoom, theme: 'dark', now, timeZone: 'Asia/Singapore' } }))
    const room = await page.evaluate(() => {
      const clip = document.querySelector('svg[data-chart] clipPath[id$="-plot"] rect').getBBox()
      const lines = [...document.querySelectorAll('svg[data-chart] path[data-kind="path"]')].map(path => ({ box: path.getBBox(), half: parseFloat(getComputedStyle(path).strokeWidth) / 2 }))
      return { above: Math.min(...lines.map(({ box, half }) => box.y - half)) - clip.y, below: clip.y + clip.height - Math.max(...lines.map(({ box, half }) => box.y + box.height + half)) }
    })
    assert.ok(room.above >= 0 && room.below >= 0, `the clip keeps the whole stroke at the plot's edges at ${zoom}%: ${JSON.stringify(room)}`)
  }
  delete charts.edges

  // Doc 24: a chart that bleeds to every tile edge draws its plot there, but its legend and axis text stay at the 14 px inset.
  for (const zoom of [100, 75]) {
    const [footprint, inputs, root] = charts.comparison
    const manifest = widget('proof.bled', '1.0.0', 'bled', inputs, { [footprint]: modify(root, bleed('all')) })
    const [width, height] = size[footprint]
    const out = await page.evaluate(json => window.mountChart(json, true), JSON.stringify({ manifest, footprint, resources: bind(inputs, bindings.comparison),
      env: { width: width * zoom / 100, height: height * zoom / 100, zoom, theme: 'dark', now, timeZone: 'Asia/Singapore' } }))
    assert.equal(out.report?.status, 'ok', 'bled chart ' + JSON.stringify(out.report))
    const placed = await page.evaluate(() => {
      const tile = document.querySelector('.hw').getBoundingClientRect(), svg = document.querySelector('svg[data-chart]').getBoundingClientRect()
      const texts = [...document.querySelectorAll('svg[data-chart] text')].map(t => t.getBoundingClientRect())
      return { svg: [svg.left - tile.left, svg.top - tile.top, tile.right - svg.right, tile.bottom - svg.bottom],
        text: [Math.min(...texts.map(r => r.left - tile.left)), Math.min(...texts.map(r => r.top - tile.top)),
          Math.min(...texts.map(r => tile.right - r.right)), Math.min(...texts.map(r => tile.bottom - r.bottom))], count: texts.length }
    })
    assert.deepEqual(placed.svg.map(Math.round), [0, 0, 0, 0], 'the bled plot reaches every edge at ' + zoom + '%')
    assert.ok(placed.count > 4 && placed.text.every(d => d >= 14 * zoom / 100 - 1), 'chart text keeps the inset at ' + zoom + '%: ' + JSON.stringify(placed.text))
  }

  // States: an empty complete window draws nothing but stays healthy; an unavailable source says so; a malformed report
  // or a report in another unit fails this tile only.
  const empty = await mount('temperature', bind([indoor], ['empty-history']))
  assert.equal(empty.empty, true)
  assert.equal(empty.shapes.filter(s => s.kind !== 'rule').length, 0)
  assert.equal(empty.state, 'empty')
  assert.equal(empty.status, 'No readings')
  const missing = await mount('temperature', bind([indoor], ['missing-history']))
  assert.equal(missing.unavailable, true)
  assert.equal(missing.state, 'unavailable')
  assert.equal(missing.status, 'Unavailable')
  assert.equal(missing.faded, true)
  const stale = await mount('temperature', bind([indoor], ['stale-history']))
  assert.equal(stale.state, 'stale')
  assert.match(stale.status, /^Updated \d{2}:\d{2}$/)
  assert.match(stale.description, /, stale\.$/)
  // Doc 27: the host fades the whole tile once and says why; the chart no longer dims its own plot.
  assert.equal(stale.faded, true)
  assert.match(stale.spoken, /^Stale, updated \d{2}:\d{2}$/)
  assert.equal(drawn.temperature.state, 'ok')
  assert.equal(drawn.temperature.status, null)
  assert.equal(drawn.temperature.faded, false)
  const broken = await mount('temperature', { indoor: { ...byId['indoor-history'], id: 'indoor', report: { ...byId['indoor-history'].report, window: { start: clock, end: clock } } } })
  assert.equal(broken.failed, 'HISTORY_SPAN')
  assert.equal(broken.report.status, 'RENDER_FAILED')
  const kelvin = await mount('temperature', { indoor: { ...byId['indoor-history'], id: 'indoor', report: { ...byId['indoor-history'].report, unit: 'K' } } })
  assert.equal(kelvin.failed, 'UNIT_MISMATCH')
  // CHART_SHOTS=dir saves each reference chart at 100% for review.
  if (process.env.CHART_SHOTS) for (const key of Object.keys(charts)) {
    const [footprint, inputs, root] = charts[key]
    const manifest = widget('proof.' + key, '1.0.0', key, inputs, { [footprint]: root })
    const [width, height] = size[footprint]
    await page.evaluate(([json]) => window.mountChart(json, true), [JSON.stringify({ manifest, footprint, resources: bind(inputs, bindings[key]),
      env: { width, height, zoom: 100, theme: 'dark', now, timeZone: 'Asia/Singapore' } })])
    await page.locator('main').screenshot({ path: `${process.env.CHART_SHOTS}/chart-${key}.png` })
  }
  if (process.env.CHART_SHOTS) for (const state of ['stale', 'empty', 'missing']) {
    const [footprint, inputs, root] = charts.temperature
    const manifest = widget('proof.' + state, '1.0.0', state, inputs, { [footprint]: root })
    const [width, height] = size[footprint]
    await page.evaluate(([json]) => window.mountChart(json, true), [JSON.stringify({ manifest, footprint, resources: bind(inputs, [state + '-history']),
      env: { width, height, zoom: 100, theme: 'dark', now, timeZone: 'Asia/Singapore' } })])
    await page.locator('main').screenshot({ path: `${process.env.CHART_SHOTS}/chart-state-${state}.png` })
  }
  assert.deepEqual(errors, [])
  for (const [key, out] of Object.entries(drawn)) console.log(key.padEnd(12), out.box.join('×'), 'domain', out.domain ?? '—', 'shapes', out.shapes.length)
} finally {
  await browser.close()
}
console.log('chart geometry proof passed')

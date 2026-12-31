import test from 'node:test'
import assert from 'node:assert/strict'
import { checkHistory } from '@haku/contracts/widgets'
import { arcPath, bandEdge, chartGeometry, dotReach, footRoom, inkReach, linearDomain, linearScale, mutedPaint, niceStep, pointAt, rescale, roundedRect, timeScale } from '../src/widgets/chart-geometry.ts'

const iso = minutes => new Date(Date.parse('2026-12-13T00:00:00Z') + minutes * 60_000).toISOString().replace('.000Z', 'Z')
const report = (kind, list, items, minutes, extra = {}) => checkHistory({
  kind, metric: 'm', unit: 'u', zone: 'Asia/Singapore', resolution: 'raw', maxItems: 100,
  window: { start: iso(0), end: iso(minutes) }, asOf: iso(minutes), generatedAt: iso(minutes), freshUntil: iso(minutes + 5), revision: 'r',
  coverage: [{ start: iso(0), end: iso(minutes) }], gaps: [], [list]: items, ...extra,
}).report
const now = Date.parse(iso(360))

test('doc 17 time scale: 180 minutes across 360 px maps 0, 1 and 180 minutes to 0, 2 and 360', () => {
  const x = timeScale(Date.parse(iso(0)), Date.parse(iso(180)), 360)
  assert.deepEqual([0, 1, 180].map(m => x(Date.parse(iso(m)))), [0, 2, 360])
  const six = timeScale(Date.parse(iso(0)), Date.parse(iso(360)), 360)
  assert.deepEqual([0, 1, 180].map(m => six(Date.parse(iso(m)))), [0, 1, 180], 'the 6h fixture maps the same offsets to 0, 1, 180')
})

test('doc 17 linear scale: domain [−5, 5] at H=100 puts −3 at 80, +2 at 30 and the baseline at 50', () => {
  const y = linearScale([-5, 5], 100)
  assert.deepEqual([-3, 2, 0].map(y), [80, 30, 50])
})

test('fit picks the smallest 1, 2 or 5 step and moves edges out; constants span the resolution; no implicit zero', () => {
  assert.equal(niceStep(3.7, 4), 1)
  assert.equal(niceStep(0.37, 4), 0.1)
  assert.equal(niceStep(7, 4), 2)
  assert.equal(niceStep(17, 4), 5)
  assert.equal(niceStep(0.01, 4, 0.1), 0.1, 'never finer than the declared resolution')
  assert.deepEqual(linearDomain({ kind: 'linear', domain: 'fit' }, [20.4, 24.1]), { domain: [20, 25], step: 1 })
  assert.deepEqual(linearDomain({ kind: 'linear', domain: 'fit' }, [20, 24]), { domain: [19, 25], step: 1 }, 'a value on a step moves out a whole step')
  assert.deepEqual(linearDomain({ kind: 'linear', domain: 'fit', resolution: 0.1 }, [22, 22]), { domain: [21.9, 22.1], step: 0.1 })
  assert.deepEqual(linearDomain({ kind: 'linear', domain: 'fit' }, [22, 22]).domain, [21, 23])
  assert.deepEqual(linearDomain({ kind: 'linear', domain: 'includeZero' }, [1, 2.6]).domain, [0, 3])
  assert.deepEqual(linearDomain({ kind: 'linear', domain: 'includeZero' }, [-3, 2]).domain, [-4, 4])
  assert.deepEqual(linearDomain({ kind: 'linear', domain: [0, 100] }, [150]).domain, [0, 100])
  assert.deepEqual(linearDomain({ kind: 'linear', domain: 'fit' }, []).domain, [0, 1], 'an all-null series has an empty state, not NaN')
})

test('band edges are shared and snapped', () => {
  const edges = Array.from({ length: 54 }, (_, i) => bandEdge(i, 53, 400))
  assert.equal(edges[0], 0)
  assert.equal(edges[53], 400)
  assert.ok(edges.every((edge, i) => i === 0 || edge >= edges[i - 1]))
})

const sampleChart = (marks, y = { kind: 'linear', domain: 'fit' }) => ({ type: 'chart', sources: { a: { ref: 'a.samples' } }, scales: { x: { kind: 'time', domain: 'window' }, y }, marks, summary: 'latest' })
const line = { type: 'line', source: 'a', x: 'at', y: 'value', paint: 'accent', gaps: 'break' }

test('lines break at nulls and gaps, and a lone sample becomes a dot', () => {
  const samples = [{ at: iso(0), value: 20 }, { at: iso(60), value: 22 }, { at: iso(120), value: null }, { at: iso(180), value: 21 },
    { at: iso(300), value: 23 }, { at: iso(330), value: 24 }]
  const data = report('sample', 'samples', samples, 360, {
    coverage: [{ start: iso(0), end: iso(240) }, { start: iso(270), end: iso(360) }], gaps: [{ start: iso(240), end: iso(270), reason: 'outage' }],
  })
  const all = chartGeometry(sampleChart([line]), { a: { items: data.samples, report: data } }, { width: 360, height: 100 }, now)
  assert.deepEqual(all.shapes[0], { kind: 'unknown', mark: -1, x: 240, width: 30 }, 'the outage is drawn as unknown, behind the marks')
  const shapes = all.shapes.slice(1), y = all.y
  assert.deepEqual(shapes.map(shape => shape.kind), ['path', 'dot', 'path'], 'null and the outage both break; 21 alone is a dot')
  assert.deepEqual(y.domain, [19, 25])
  assert.equal(shapes[0].d, 'M0 83.33 L60 50')
  assert.deepEqual(shapes[1].at.map(v => Math.round(v * 100) / 100), [180, 66.67])
})

test('stepAfter holds each value until the next instant; areas close each run to the plot bottom', () => {
  const data = report('sample', 'samples', [{ at: iso(0), value: 1 }, { at: iso(180), value: 3 }], 360)
  const step = chartGeometry(sampleChart([{ ...line, curve: 'stepAfter' }], { kind: 'linear', domain: [0, 4] }), { a: { items: data.samples, report: data } }, { width: 360, height: 100 }, now)
  assert.equal(step.shapes[0].d, 'M0 75 L180 75 L180 25')
  const area = chartGeometry(sampleChart([{ ...line, type: 'area', baseline: 'plotMin' }], { kind: 'linear', domain: [0, 4] }), { a: { items: data.samples, report: data } }, { width: 360, height: 100 }, now)
  assert.equal(area.shapes[0].d, 'M0 75 L180 25 L180 100 L0 100 Z')
  assert.equal(area.shapes[0].fill, true)
  const lone = report('sample', 'samples', [{ at: iso(0), value: 1 }], 360)
  assert.deepEqual(chartGeometry(sampleChart([{ ...line, type: 'area' }]), { a: { items: lone.samples, report: lone } }, { width: 360, height: 100 }, now).shapes, [], 'a single-point area has no extent')
})

test('a fixed domain clips and counts; a threshold outside it stays visible with an off-scale cue', () => {
  const data = report('sample', 'samples', [{ at: iso(0), value: 50 }, { at: iso(60), value: 150 }], 360)
  const rule = { type: 'rule', axis: 'y', value: 120, paint: 'secondary', label: '120' }
  const { shapes, clipped } = chartGeometry(sampleChart([line, rule], { kind: 'linear', domain: [0, 100] }), { a: { items: data.samples, report: data } }, { width: 360, height: 100 }, now)
  assert.equal(clipped, 1)
  assert.equal(shapes[0].d, 'M0 50 L60 0')
  assert.deepEqual(shapes[1], { kind: 'rule', mark: 1, y: 0, value: 120, paint: 'secondary', label: '120', offScale: 'above' })
})

test('fit includes rules so a threshold is in view', () => {
  const data = report('sample', 'samples', [{ at: iso(0), value: 20.4 }, { at: iso(60), value: 22.8 }], 360)
  const rule = { type: 'rule', axis: 'y', value: 24, paint: 'secondary' }
  const { y, shapes } = chartGeometry(sampleChart([line, rule]), { a: { items: data.samples, report: data } }, { width: 360, height: 100 }, now)
  assert.deepEqual(y.domain, [20, 25])
  assert.equal(shapes[1].offScale, undefined)
})

test('bars use real bucket edges, leave unknown buckets empty and mark only the current one', () => {
  const hour = (h, delta, partial = false) => ({ start: iso(h * 60), end: iso(h * 60 + 60), delta, partial, reset: false })
  const data = report('delta', 'buckets', [hour(0, 1), hour(1, 2), hour(2, null), { ...hour(3, 0.5, true), end: iso(210) }], 210,
    { resolution: 'hour', coverage: [{ start: iso(0), end: iso(120) }, { start: iso(180), end: iso(210) }], gaps: [{ start: iso(120), end: iso(180), reason: 'reset' }] })
  const chart = { type: 'chart', sources: { e: { ref: 'e.buckets' } }, scales: { x: { kind: 'time', domain: 'window' }, y: { kind: 'linear', domain: 'includeZero' } },
    marks: [{ type: 'bar', source: 'e', x: 'start', x2: 'end', y: 'delta', baseline: 0, paint: 'accent', emphasis: 'current' }], summary: 'sum' }
  const drawn = chartGeometry(chart, { e: { items: data.buckets, report: data } }, { width: 210, height: 100 }, Date.parse(iso(205)))
  const y = drawn.y, shapes = drawn.shapes.filter(s => s.kind === 'rect')
  assert.deepEqual(drawn.shapes[0], { kind: 'unknown', mark: -1, x: 120, width: 60 })
  assert.deepEqual(y.domain, [0, 2.5], 'span 2 over 4 intervals steps by 0.5; the max sits on a step, so it moves out one')
  assert.deepEqual(shapes.map(s => [s.x, s.width, Math.round(s.height * 100) / 100, s.paint, !!s.muted]), [
    [0, 60, 40, 'accent', true], [60, 60, 80, 'accent', true], [180, 30, 20, 'accent', false],
  ])
  assert.equal(shapes[2].partial, true)
})

test('intervals clip to the window, keep true widths and end an open span at min(asOf, now, window end)', () => {
  const data = report('state', 'intervals', [
    { start: iso(0), end: iso(4), state: 'open', carryIn: true },
    { start: iso(4), end: iso(200), state: 'closed', carryIn: false },
    { start: iso(200), end: iso(201), state: 'open', carryIn: false },
    { start: iso(201), end: iso(330), state: 'closed', carryIn: false },
    { start: iso(330), end: null, state: 'open', carryIn: false },
  ], 360, { asOf: iso(350), coverage: [{ start: iso(0), end: iso(350) }] })
  const chart = { type: 'chart', sources: { d: { ref: 'd.intervals' } }, scales: { x: { kind: 'time', domain: 'window' } },
    marks: [{ type: 'interval', source: 'd', x: 'start', x2: 'end', where: { field: 'state', equals: 'open' }, openEnd: 'asOf', paint: 'accent' }], summary: 'transitions' }
  const drawn = chartGeometry(chart, { d: { items: data.intervals, report: data } }, { width: 360, height: 40 }, now)
  assert.deepEqual(drawn.shapes.map(s => s.kind), ['track', 'rect', 'rect', 'rect'], 'covered through asOf, so nothing unknown')
  assert.equal(drawn.shapes[0].width, 350, 'the lane stops at asOf; later time is unobserved, not closed')
  const shapes = drawn.shapes.filter(s => s.kind === 'rect')
  assert.deepEqual(shapes.map(s => [s.x, s.width, s.height, !!s.openEnd]), [[0, 4, 40, false], [200, 1, 40, false], [330, 20, 40, true]])
})

test('heatmap cells: Sunday-first grid from 6 Dec 2026, inclusive lower color edges, zero painted, absent unpainted', () => {
  const chart = { type: 'chart', sources: { d: { ref: 'g.days' } }, summary: 'sum',
    scales: { x: { kind: 'band', field: 'weekIndex', count: 53 }, y: { kind: 'band', field: 'weekday', count: 7 },
      color: { kind: 'steps', field: 'count', thresholds: [1, 4, 8, 12], paints: ['track', 'levelFaint', 'level', 'levelStrong', 'accent'] } },
    marks: [{ type: 'rect', source: 'd', x: 'weekIndex', y: 'weekday', color: 'count' }] }
  const days = [
    { date: '2026-12-12', weekIndex: 0, weekday: 6, count: 0 }, { date: '2026-12-13', weekIndex: 1, weekday: 0, count: 4 },
    { date: '2026-12-14', weekIndex: 1, weekday: 1, count: 12 }, { date: '2026-12-15', weekIndex: 1, weekday: 2, count: 3 },
  ]
  const { shapes } = chartGeometry(chart, { d: { items: days } }, { width: 530, height: 70 }, now)
  assert.deepEqual(shapes.map(s => [s.x, s.y, s.width, s.height, s.paint]), [
    [0, 60, 10, 10, 'track'], [10, 0, 10, 10, 'level'], [10, 10, 10, 10, 'accent'], [10, 20, 10, 10, 'levelFaint'],
  ])
})

test('hostile items never produce NaN', () => {
  const data = { items: [{ at: 'yesterday', value: 1 }, { at: iso(10), value: 'x' }, { at: iso(20), value: Infinity }, { value: 3 }, null].filter(Boolean) }
  const { shapes, y } = chartGeometry(sampleChart([line, { ...line, type: 'point' }, { type: 'label', source: 'a', stat: 'max', field: 'value' }]), { a: data }, { width: 100, height: 100 }, now)
  assert.deepEqual(shapes, [])
  assert.ok(y.domain.every(Number.isFinite))
})

test('unknown time is shaded for one series and the state lane steps around it; overlaid series shade nothing', () => {
  const door = report('state', 'intervals', [
    { start: iso(0), end: iso(120), state: 'closed', carryIn: true },
    { start: iso(120), end: iso(180), state: 'unknown', carryIn: false },
    { start: iso(180), end: null, state: 'open', carryIn: false },
  ], 360, { coverage: [{ start: iso(0), end: iso(120) }, { start: iso(180), end: iso(360) }], gaps: [{ start: iso(120), end: iso(180), reason: 'unknown' }] })
  const chart = { type: 'chart', sources: { d: { ref: 'd.intervals' } }, scales: { x: { kind: 'time', domain: 'window' } },
    marks: [{ type: 'interval', source: 'd', x: 'start', x2: 'end', where: { field: 'state', equals: 'open' }, openEnd: 'asOf', paint: 'accent' }], summary: 'transitions' }
  const { shapes } = chartGeometry(chart, { d: { items: door.intervals, report: door } }, { width: 360, height: 40 }, now)
  assert.deepEqual(shapes.map(s => [s.kind, s.x, s.width]), [['unknown', 120, 60], ['track', 0, 120], ['track', 180, 180], ['rect', 180, 180]])
  const a = report('sample', 'samples', [{ at: iso(0), value: 1 }, { at: iso(300), value: 2 }], 360, { coverage: [{ start: iso(0), end: iso(300) }] })
  const b = report('sample', 'samples', [{ at: iso(0), value: 1 }, { at: iso(300), value: 2 }], 360)
  const two = { type: 'chart', sources: { a: { ref: 'a.samples' }, b: { ref: 'b.samples' } }, scales: { x: { kind: 'time', domain: 'window' }, y: { kind: 'linear', domain: 'fit' } },
    marks: [{ ...line, source: 'a' }, { ...line, source: 'b' }], summary: 'compare' }
  assert.equal(chartGeometry(two, { a: { items: a.samples, report: a }, b: { items: b.samples, report: b } }, { width: 360, height: 100 }, now).shapes.filter(s => s.kind === 'unknown').length, 0)
})

test('band grids use square whole-pixel cells centred in the plot, with inclusive lower color bins', () => {
  const chart = { type: 'chart', sources: { d: { ref: 'g.days' } }, summary: 'sum',
    scales: { x: { kind: 'band', field: 'weekIndex', count: 53 }, y: { kind: 'band', field: 'weekday', count: 7 },
      color: { kind: 'steps', field: 'count', thresholds: [1, 4], paints: ['track', 'level', 'accent'] } },
    marks: [{ type: 'rect', source: 'd', x: 'weekIndex', y: 'weekday', color: 'count' }] }
  const days = [{ weekIndex: 0, weekday: 0, count: 0 }, { weekIndex: 52, weekday: 6, count: 4 }, { weekIndex: 1, weekday: 3, count: 1 }, { weekIndex: 53, weekday: 0, count: 2 }]
  const { shapes, clipped } = chartGeometry(chart, { d: { items: days } }, { width: 360, height: 100 }, now)
  assert.deepEqual(shapes.map(s => [s.x, s.y, s.width, s.height, s.paint]), [[21, 29, 6, 6, 'track'], [333, 65, 6, 6, 'accent'], [27, 47, 6, 6, 'level']])
  assert.equal(clipped, 1)
})

test('emphasis mutes past buckets only, and tiny non-zero buckets keep a visible height', () => {
  const hour = (h, delta, partial = false) => ({ start: iso(h * 60), end: iso(h * 60 + 60), delta, partial, reset: false })
  const data = report('delta', 'buckets', [hour(0, 100), hour(1, 0), hour(2, 0.01), { ...hour(3, 0.01, true), end: iso(210) }], 210, { resolution: 'hour' })
  const chart = { type: 'chart', sources: { e: { ref: 'e.buckets' } }, scales: { x: { kind: 'time', domain: 'window' }, y: { kind: 'linear', domain: 'includeZero' } },
    marks: [{ type: 'bar', source: 'e', x: 'start', x2: 'end', y: 'delta', baseline: 0, paint: 'accent', emphasis: 'current' }], summary: 'sum' }
  const shapes = chartGeometry(chart, { e: { items: data.buckets, report: data } }, { width: 210, height: 100 }, Date.parse(iso(205))).shapes.filter(s => s.kind === 'rect')
  assert.deepEqual(shapes.map(s => [Math.round(s.height * 100) / 100, !!s.muted, !!s.current]), [[100 * 100 / 150, true, false], [0, true, false], [1, true, false], [2, false, true]].map(([h, o, c]) => [Math.round(h * 100) / 100, o, c]))
})

test('a rescale carries old pixels onto new ones, and the new path starts on the old one', () => {
  const W = 400, H = 160
  const from = { width: W, height: H, x: [0, 6000], y: [20, 24] }, to = { width: W, height: H, x: [300, 6300], y: [20, 27] }
  const move = rescale(from, to)
  const parse = list => { const [tx, ty, sx, sy] = list.match(/-?[\d.e+-]+(?=px|,|\))/g).map(Number); return ([x, y]) => [tx + sx * x, ty + sy * y] }
  const toNew = parse(move.to), backToOld = parse(move.from)
  for (const [t, v] of [[300, 21], [3000, 22.5], [6000, 23.9]]) {
    const old = [timeScale(0, 6000, W)(t), linearScale([20, 24], H)(v)]
    const fresh = [timeScale(300, 6300, W)(t), linearScale([20, 27], H)(v)]
    const moved = toNew(old), started = backToOld(fresh)
    assert.ok(Math.hypot(moved[0] - fresh[0], moved[1] - fresh[1]) < 1e-9, `old ${old} lands on new ${fresh}, got ${moved}`)
    assert.ok(Math.hypot(started[0] - old[0], started[1] - old[1]) < 1e-9, `new ${fresh} starts on old ${old}, got ${started}`)
  }
  assert.equal(rescale(from, { ...from }), undefined, 'unchanged axes do not move')
  assert.equal(rescale(from, { ...to, width: W + 10 }), undefined, 'a resize is not a rescale')
})

test('a forecast chart spans its own instants (HAK-296)', async () => {
  const { timeDomain } = await import('../src/widgets/chart-geometry.ts')
  const chart = { type: 'chart', sources: { hours: { ref: 'w.hourly' } }, summary: 'extrema',
    scales: { x: { kind: 'time', domain: 'items' }, y: { kind: 'linear', domain: 'fit' } },
    marks: [{ type: 'line', source: 'hours', x: 'time', y: 'temperature', paint: 'accent', gaps: 'break' }] }
  const items = [0, 60, 120].map((m, i) => ({ time: iso(m), temperature: 26 + i }))
  assert.deepEqual(timeDomain(chart, { hours: { items } }), [Date.parse(iso(0)), Date.parse(iso(120))])
  assert.deepEqual(timeDomain(chart, { hours: { items: items.slice(0, 1) } }), [Date.parse(iso(-30)), Date.parse(iso(30))])
  assert.equal(timeDomain(chart, { hours: { items: [] } }), undefined)
  const geometry = chartGeometry(chart, { hours: { items } }, { width: 120, height: 40 }, now)
  const path = geometry.shapes.find(shape => shape.kind === 'path')
  assert.match(path.d, /^M0[ ,]/)
  assert.deepEqual(geometry.x.domain, [Date.parse(iso(0)), Date.parse(iso(120))])
})

test('columns fit by width, at least one and at most the limit', async () => {
  const { columnCount } = await import('../src/widgets/model.ts')
  assert.equal(columnCount(300, 44, 4, 12), 6)
  assert.equal(columnCount(20, 44, 4, 12), 1)
  assert.equal(columnCount(2000, 44, 4, 12), 12)
})

test('a monotone curve passes through every point and never overshoots a segment (HAK-458)', async () => {
  const { monotonePath } = await import('../src/widgets/chart-geometry.ts')
  const points = [[0, 50], [10, 10], [20, 10], [30, 60], [40, 55]]
  const d = monotonePath(points)
  assert.ok(d.startsWith('M0 50'))
  for (const [x, y] of points.slice(1)) assert.ok(d.includes(` ${x} ${y}`), `ends a segment at ${x},${y}`)
  // Each segment's control points stay between its two values, so the curve can't rise above or dip below them.
  const segments = d.split(' C').slice(1).map(part => part.split(' ').map(Number))
  segments.forEach(([, c1, , c2, , y1], i) => {
    const y0 = points[i][1], lo = Math.min(y0, y1), hi = Math.max(y0, y1)
    assert.ok(c1 >= lo && c1 <= hi && c2 >= lo && c2 <= hi, `segment ${i} stays within ${lo}–${hi}`)
  })
  assert.equal(monotonePath([[0, 0], [10, 10]]), 'M0 0 L10 10')
})

test('half-step padding puts each forecast item in the middle of its column (HAK-458)', () => {
  const items = [0, 60, 120, 180].map(m => ({ time: iso(m), t: m }))
  const chart = padding => ({ type: 'chart', sources: { a: { ref: 'w.hourly' } }, summary: 'latest',
    scales: { x: { kind: 'time', domain: 'items', ...(padding ? { padding } : {}) }, y: { kind: 'linear', domain: [0, 200] } },
    marks: [{ type: 'point', source: 'a', x: 'time', y: 't', paint: 'accent' }] })
  const xs = c => chartGeometry(c, { a: { items } }, { width: 400, height: 100 }, now).shapes.map(s => Math.round(s.at[0] * 100) / 100)
  assert.deepEqual(xs(chart()), [0, 133.33, 266.67, 400])
  // Four columns of 100: centres at 50, 150, 250, 350.
  assert.deepEqual(xs(chart('halfStep')), [50, 150, 250, 350])
})

test('minSpan widens a narrow fit around the data, so a small wobble stays small (HAK-462)', () => {
  // 27.2–28.4 alone fills the plot; with minSpan 10 it covers 22.8–32.8, then steps out to 5s.
  assert.deepEqual(linearDomain({ kind: 'linear', domain: 'fit', minSpan: 10 }, [27.2, 28.4]), { domain: [20, 35], step: 5 })
  assert.deepEqual(linearDomain({ kind: 'linear', domain: 'fit', minSpan: 10 }, [20, 40]).domain, linearDomain({ kind: 'linear', domain: 'fit' }, [20, 40]).domain, 'a wide fit is unchanged')
  assert.deepEqual(linearDomain({ kind: 'linear', domain: 'fit', minSpan: 4 }, [25, 25]), { domain: [22, 28], step: 1 }, 'a constant series spans minSpan too')
})

// ---- HAK-484: bars on categories, ranges, tracks, corners, dividers and emphasis ----
const rooms = [['Living', 22.8], ['Bed', 24.1], ['Study', 25.6], ['Kids', 23.4], ['Kitchen', 26.2]].map(([name, value], index) => ({ entry: { name, index }, value }))
const roomChart = bar => ({ type: 'chart', sources: { r: { ref: 'rooms.entries' } }, scales: { x: { kind: 'category', field: 'entry.name' }, y: { kind: 'linear', domain: [18, 27] } },
  marks: [{ type: 'bar', source: 'r', x: 'entry.name', y: 'value', baseline: 18, paint: 'accent', ...bar }], summary: 'latest' })

test('category bars: one band per item in list order, 0.6 of the band by default, a fixed width centred, dividers between bands', () => {
  const drawn = chartGeometry(roomChart({ dividers: true }), { r: { items: rooms } }, { width: 500, height: 90 }, now)
  const bars = drawn.shapes.filter(s => s.kind === 'rect')
  assert.deepEqual(bars.map(s => [s.x, s.width]), [[20, 60], [120, 60], [220, 60], [320, 60], [420, 60]])
  assert.deepEqual(bars.map(s => Math.round(s.y * 10) / 10), [42, 29, 14, 36, 8])
  assert.deepEqual(drawn.shapes.filter(s => s.kind === 'divider').map(s => s.x), [100, 200, 300, 400])
  assert.deepEqual(drawn.categories.map(c => [c.at, c.text]), [[50, 'Living'], [150, 'Bed'], [250, 'Study'], [350, 'Kids'], [450, 'Kitchen']])
  assert.deepEqual(drawn.current, { at: 450, text: 'Kitchen' }, 'the last item is current on a category scale')
  const fixed = chartGeometry(roomChart({ width: 30 }), { r: { items: rooms } }, { width: 500, height: 90 }, now).shapes.filter(s => s.kind === 'rect')
  assert.deepEqual(fixed.map(s => s.x), [35, 135, 235, 335, 435])
})

test('emphasis: atLeast mutes the bars below it; current mutes all but the current one; corners round all but a square base', () => {
  const drawn = chartGeometry(roomChart({ emphasis: { atLeast: 25.5 }, cornerRadius: 4, squareBase: true }), { r: { items: rooms } }, { width: 500, height: 90 }, now)
  const bars = drawn.shapes.filter(s => s.kind === 'rect')
  assert.deepEqual(bars.map(s => !!s.muted), [true, true, false, true, false])
  assert.deepEqual([bars[0].radius, bars[0].base], [4, 'bottom'])
  const current = chartGeometry(roomChart({ emphasis: 'current' }), { r: { items: rooms } }, { width: 500, height: 90 }, now).shapes.filter(s => s.kind === 'rect')
  assert.deepEqual(current.map(s => !!s.muted), [true, true, true, true, false])
})

test('range bars run from y to y2 in a full-height track; a capsule is never shorter than it is wide', () => {
  const day = 86_400_000, start = Date.parse('2026-12-06T02:00:00Z')
  const point = (t, value) => ({ at: new Date(t).toISOString().replace('.000Z', 'Z'), value })
  const buckets = [[20, 26], [21, 27], [22.5, 23], [19.8, 24.1]].map(([low, high], i) => {
    const from = start + i * day
    return { start: point(from).at, end: point(from + day).at, first: point(from, low), last: point(from + day - 60_000, low), min: point(from + 1000, low), max: point(from + 2000, high), count: 4 }
  })
  const data = checkHistory({ kind: 'envelope', metric: 'm', unit: '°C', zone: 'UTC', resolution: 'day', maxItems: 4,
    window: { start: buckets[0].start, end: buckets[3].end }, asOf: buckets[3].end, generatedAt: buckets[3].end, freshUntil: buckets[3].end, revision: 'r',
    coverage: [{ start: buckets[0].start, end: buckets[3].end }], gaps: [], buckets }).report
  const chart = { type: 'chart', sources: { d: { ref: 'd.buckets' } }, scales: { x: { kind: 'time', domain: 'window' }, y: { kind: 'linear', domain: [18, 28] } },
    marks: [{ type: 'bar', source: 'd', x: 'start', x2: 'end', y: 'min.value', y2: 'max.value', paint: 'accent', width: 14, cornerRadius: 'capsule', track: true, emphasis: 'current' }], summary: 'extrema' }
  const drawn = chartGeometry(chart, { d: { items: data.buckets, report: data } }, { width: 400, height: 100 }, Date.parse(buckets[3].end))
  const bars = drawn.shapes.filter(s => s.kind === 'rect'), tracks = drawn.shapes.filter(s => s.kind === 'track')
  assert.deepEqual(tracks.map(s => [s.x, s.y, s.width, s.height, s.radius]), [[43, 0, 14, 100, 7], [143, 0, 14, 100, 7], [243, 0, 14, 100, 7], [343, 0, 14, 100, 7]])
  assert.deepEqual(bars.map(s => [Math.round(s.y * 10) / 10, Math.round(s.height * 10) / 10, s.radius]), [[20, 60, 7], [10, 60, 7], [45.5, 14, 7], [39, 43, 7]],
    'the 0.5° day grows to a 14 px capsule around its middle')
  assert.deepEqual(bars.map(s => !!s.muted), [true, true, true, false], 'the last bucket reaches the end of a window that ends now: it is current')
  assert.deepEqual(drawn.current, { at: 350, t: Date.parse(buckets[3].start), span: day })
  assert.deepEqual(drawn.buckets.map(b => b.at), [50, 150, 250, 350])
})

test('buckets still to come in the window get faint dots at the baseline, no more than the report may carry', () => {
  const hour = (h, delta, partial = false) => ({ start: iso(h * 60), end: iso(h * 60 + 60), delta, partial, reset: false })
  const data = report('delta', 'buckets', [hour(0, 1), hour(1, 2), { ...hour(2, 0.5, true) }], 150, { resolution: 'hour', maxItems: 6,
    window: { start: iso(0), end: iso(600) }, coverage: [{ start: iso(0), end: iso(150) }] })
  const chart = { type: 'chart', sources: { e: { ref: 'e.buckets' } }, scales: { x: { kind: 'time', domain: 'window' }, y: { kind: 'linear', domain: 'includeZero' } },
    marks: [{ type: 'bar', source: 'e', x: 'start', x2: 'end', y: 'delta', paint: 'accent', future: 'dots', cornerRadius: 'capsule' }], summary: 'sum' }
  const drawn = chartGeometry(chart, { e: { items: data.buckets, report: data } }, { width: 600, height: 100 }, Date.parse(iso(150)))
  const dots = drawn.shapes.filter(s => s.kind === 'dot')
  assert.deepEqual(dots.map(s => [s.at[0], s.faint, s.paint]), [210, 270, 330, 390, 450, 510].map(x => [x, true, 'secondary']), 'hours 3 to 8: six, the report\'s maxItems')
  assert.ok(dots.every(s => s.at[1] < 100 && s.at[1] >= 98))
  assert.deepEqual(drawn.current, { at: 150, t: Date.parse(iso(120)), span: 3_600_000 })
})

test('drawing helpers: a rounded rect keeps its base square, arcs run clockwise from twelve, the muted mix follows the theme', () => {
  assert.equal(roundedRect(0, 0, 10, 20, 4, 'bottom'), 'M4 0H6A4 4 0 0 1 10 4V20H0V4A4 4 0 0 1 4 0Z')
  assert.equal(roundedRect(0, 0, 10, 6, 'x' === 'x' ? 99 : 0), 'M3 0H7A3 3 0 0 1 10 3V3A3 3 0 0 1 7 6H3A3 3 0 0 1 0 3V3A3 3 0 0 1 3 0Z', 'the radius never passes half the shorter side')
  assert.equal(arcPath([50, 50], 40, 0, 90), 'M50 10A40 40 0 0 1 90 50')
  assert.match(arcPath([50, 50], 40, 0, 360), /^M50 10A40 40 0 1 1 50 90A40 40 0 1 1 50 10$/)
  assert.equal(mutedPaint('#ff8a4c', 'dark'), 'color-mix(in srgb, #ff8a4c 24%, #55585f)')
  assert.equal(mutedPaint('#ff8a4c', 'light'), 'color-mix(in srgb, #ff8a4c 32%, #e9e9e6)')
})

// ---- HAK-485: end dot, mean rule ----
test('a line\'s end dot sits on its latest point; a mean rule carries its value for the label', () => {
  const data = report('sample', 'samples', [{ at: iso(0), value: 10 }, { at: iso(60), value: 20 }, { at: iso(120), value: 30 }, { at: iso(180), value: null }], 360)
  const chart = sampleChart([{ ...line, endDot: true }, { type: 'rule', axis: 'y', value: { stat: 'mean', source: 'a', field: 'value' }, paint: 'secondary', label: '{value} AVG', labelAlign: 'start' }],
    { kind: 'linear', domain: [0, 40] })
  const { shapes } = chartGeometry(chart, { a: { items: data.samples, report: data } }, { width: 360, height: 100 }, now)
  assert.deepEqual(shapes.find(s => s.kind === 'endDot'), { kind: 'endDot', mark: 0, at: [120, 25], paint: 'accent' })
  assert.deepEqual(shapes.find(s => s.kind === 'rule'), { kind: 'rule', mark: 1, y: 50, value: 20, paint: 'secondary', label: '{value} AVG', labelAlign: 'start' })
})

// ---- HAK-486: parts of a whole ----
const meters = [['Aircon', 1.2, 'blue'], ['Kitchen', 0.6, 'teal'], ['Off', 0, 'red'], ['Other', 0.2, 'grey']].map(([name, value, color], index) => ({ value, entry: { name, color, index } }))
const partsChart = mark => ({ type: 'chart', sources: { m: { ref: 'm.entries' } }, scales: {}, summary: 'latest', marks: [{ type: 'parts', source: 'm', value: 'value', paint: 'entry', ...mark }] })

test('a split bar shares the width by value with even gaps, each part in its entry colour; empty parts drop out', () => {
  const parts = chartGeometry(partsChart({ shape: 'bar', gap: 4 }), { m: { items: meters } }, { width: 208, height: 40 }, now).shapes
  const r = n => Math.round(n * 1000) / 1000
  assert.deepEqual(parts.map(s => [r(s.x), r(s.width), s.y, s.height, s.radius, s.tone, s.index]), [
    [0, 120, 14, 12, 6, 'blue', 0], [124, 60, 14, 12, 6, 'teal', 1], [188, 20, 14, 12, 6, 'grey', 3]])
})

test('a donut: round-capped parts with even gaps, a lone part the whole ring, the total in the middle', () => {
  const { shapes } = chartGeometry(partsChart({ shape: 'ring', thickness: 10, gap: 4, center: { total: true, unit: 'kW' } }), { m: { items: meters } }, { width: 100, height: 100 }, now)
  const arcs = shapes.filter(s => s.kind === 'arc')
  assert.equal(arcs.length, 3)
  const degrees = px => px / 45 * 180 / Math.PI
  // Every gap between parts is the same: two caps and the gap, whatever the parts' sizes.
  const between = arcs.map((arc, i) => ((arcs[(i + 1) % arcs.length].start - arc.end) + 360) % 360)
  for (const gap of between) assert.ok(Math.abs(gap - (degrees(10) + degrees(4))) < 1e-9, String(gap))
  assert.deepEqual(arcs.map(s => [s.radius, s.stroke, s.center]), Array(3).fill([45, 10, [50, 50]]))
  assert.deepEqual(shapes.find(s => s.kind === 'total'), { kind: 'total', mark: 0, at: [50, 50], radius: 45, value: 2, unit: 'kW' })
  const one = chartGeometry(partsChart({ shape: 'ring' }), { m: { items: meters.slice(0, 1) } }, { width: 100, height: 100 }, now).shapes
  assert.deepEqual([one[0].start, one[0].end], [0, 360])
})

test('a track cut at a goal crosses every track; the current range bar carries a dot at its latest reading (HAK-488)', () => {
  const day = 86_400_000, start = Date.parse('2026-12-06T00:00:00Z')
  const stamp = t => new Date(t).toISOString().replace('.000Z', 'Z')
  const deltas = [120, 300, null, 260].map((delta, i) => ({ start: stamp(start + i * day), end: stamp(start + (i + 1) * day), delta, partial: i === 3, reset: false }))
  const water = checkHistory({ kind: 'delta', metric: 'water', unit: 'L', zone: 'UTC', resolution: 'day', maxItems: 4,
    window: { start: deltas[0].start, end: deltas[3].end }, asOf: stamp(start + 3.5 * day), generatedAt: stamp(start + 3.5 * day), freshUntil: stamp(start + 4 * day), revision: 'r',
    coverage: [{ start: deltas[0].start, end: stamp(start + 3.5 * day) }], gaps: [], buckets: deltas }).report
  const chart = { type: 'chart', sources: { d: { ref: 'd.buckets' } }, scales: { x: { kind: 'time', domain: 'window' }, y: { kind: 'linear', domain: [0, 400] } },
    marks: [{ type: 'bar', source: 'd', x: 'start', x2: 'end', y: 'delta', paint: 'blue', width: 10, cornerRadius: 'capsule', track: { cut: 250 }, emphasis: { atLeast: 250 } }], summary: 'sum' }
  const drawn = chartGeometry(chart, { d: { items: water.buckets, report: water } }, { width: 400, height: 100 }, start + 3.5 * day)
  assert.deepEqual(drawn.shapes.filter(s => s.kind === 'cut').map(s => [s.x, s.y, s.width]), [[45, 37.5, 10], [145, 37.5, 10], [245, 37.5, 10], [345, 37.5, 10]],
    'the day with no total keeps its track and its cut')
  assert.deepEqual(drawn.shapes.filter(s => s.kind === 'rect').map(s => !!s.muted), [true, false, false], 'days that reach the goal are in full colour')

  const ranges = [[20, 26, 21], [19.8, 24.1, 23.5]].map(([low, high, last], i) => {
    const from = start + i * day, point = (t, value) => ({ at: stamp(t), value })
    return { start: stamp(from), end: stamp(from + day), first: point(from, low), last: point(from + 3000, last), min: point(from + 1000, low), max: point(from + 2000, high), count: 4 }
  })
  const room = checkHistory({ kind: 'envelope', metric: 'm', unit: '°C', zone: 'UTC', resolution: 'day', maxItems: 2,
    window: { start: ranges[0].start, end: ranges[1].end }, asOf: stamp(start + 1.5 * day), generatedAt: stamp(start + 1.5 * day), freshUntil: stamp(start + 2 * day), revision: 'r',
    coverage: [{ start: ranges[0].start, end: stamp(start + 1.5 * day) }], gaps: [], buckets: ranges }).report
  const range = { type: 'chart', sources: { d: { ref: 'd.buckets' } }, scales: { x: { kind: 'time', domain: 'window' }, y: { kind: 'linear', domain: [18, 28] } },
    marks: [{ type: 'bar', source: 'd', x: 'start', x2: 'end', y: 'min.value', y2: 'max.value', paint: 'violet', width: 14, cornerRadius: 'capsule', track: true, emphasis: 'current', currentDot: 'last.value' }], summary: 'extrema' }
  const dots = chartGeometry(range, { d: { items: room.buckets, report: room } }, { width: 200, height: 100 }, start + 1.5 * day).shapes.filter(s => s.kind === 'currentDot')
  assert.deepEqual(dots.map(s => [s.at[0], Math.round(s.at[1] * 10) / 10, s.paint]), [[150, 45, 'violet']], 'only today, at 23.5°')
})

test('a donut\'s total takes the parts\' shared unit when it names none (HAK-490)', () => {
  const total = items => chartGeometry(partsChart({ shape: 'ring', center: { total: true } }), { m: { items } }, { width: 100, height: 100 }, now).shapes.find(s => s.kind === 'total')
  assert.equal(total(meters.map(item => ({ ...item, unit: 'kW' }))).unit, 'kW')
  assert.equal(total(meters.map((item, i) => ({ ...item, unit: i ? 'kW' : 'W' }))).unit, undefined)
})

test('the plot clip opens by a line\'s half stroke or a dot\'s radius, and stays shut for bars and areas', () => {
  const path = { kind: 'path', mark: 0, d: 'M0 0L10 0', paint: 'accent' }
  assert.equal(inkReach([{ ...path, fill: false, stroke: 3 }]), 2.5)
  assert.equal(inkReach([{ ...path, fill: false, stroke: 2 }, { kind: 'dot', mark: 1, at: [0, 0], radius: 4, paint: 'accent' }]), 5)
  assert.equal(inkReach([{ ...path, fill: true }, { kind: 'rect', mark: 1, x: 0, y: 0, width: 4, height: 9, paint: 'accent' }]), 0)
  assert.equal(inkReach([]), 0)
  assert.equal(dotReach([{ kind: 'dot', mark: 1, at: [0, 0], radius: 4, paint: 'accent' }]), 5, 'a dot keeps its sides too')
  assert.equal(dotReach([{ ...path, fill: false, stroke: 3 }]), 0, 'a line starts flush with the plot')
})

test('a line on a fixed minimum keeps room above the tile edge, while its area still reaches it (HAK-831)', () => {
  const chart = (y, marks) => ({ sources: { a: { ref: 'a.samples' } }, scales: { x: { kind: 'time', domain: 'window' }, y: { kind: 'linear', ...y } }, marks, summary: 'latest' })
  const line = { type: 'line', source: 'a', x: 'at', y: 'value', paint: 'accent' }, area = { ...line, type: 'area' }
  const fixed = chart({ domain: [0, 10] }, [area, line])
  assert.equal(footRoom(fixed, 8), 3)
  assert.equal(footRoom(chart({ domain: [0, 10] }, [{ ...line, endDot: true }]), 8), 10, 'an end dot keeps its halo')
  assert.equal(footRoom(chart({ domain: 'fit' }, [line]), 8), 0, 'a fitted scale leaves its own room')
  assert.equal(footRoom(chart({ domain: 'fit', padding: 'none' }, [line]), 8), 3)
  assert.equal(footRoom(chart({ domain: [0, 10] }, [line, { type: 'bar', source: 'a', x: 'at', y: 'value', paint: 'accent' }]), 8), 0, 'bars stand on the edge')
  const samples = report('sample', 'samples', [[0, -4], [180, 0], [270, 10]].map(([m, value]) => ({ at: iso(m), value })), 360)
  const { shapes } = chartGeometry(fixed, { a: { items: samples.samples, report: samples } }, { width: 100, height: 60, foot: 10 }, now)
  assert.equal(shapes.find(s => s.kind === 'path' && !s.fill).d, 'M0 50 L50 50 L75 0')
  assert.match(shapes.find(s => s.fill).d, /L75 60 L0 60 Z$/)
})

// ---- Now, the past and room for labels (HAK-837) ----
const dayChart = (marks, room, y = {}) => ({ type: 'chart', sources: { d: { ref: 'w.today' } }, summary: 'extrema',
  scales: { x: { kind: 'time', domain: 'items' }, y: { kind: 'linear', domain: 'fit', padding: 'none', ...(room ? { room } : {}), ...y } }, marks })
const curve = { type: 'line', source: 'd', x: 'time', y: 'value', paint: 'primary', gaps: 'break', nowDot: true, past: 'faint' }
const hours = values => ({ d: { items: values.map((value, i) => ({ time: iso(i * 60), value })) } })

test('a line marks now with a dot on itself and knows what has passed; an upright line stops above the room below', () => {
  const at = Date.parse(iso(90))
  const { shapes } = chartGeometry(dayChart([curve, { type: 'now', paint: 'primary' }]), hours([10, 20, 10]), { width: 120, height: 100, head: 20, foot: 30 }, at)
  assert.equal(shapes.find(shape => shape.kind === 'path').faintTo, 90)
  assert.deepEqual(shapes.find(shape => shape.kind === 'nowDot').at, [90, 45], 'halfway down from 20 to 10, between the room above and below')
  assert.deepEqual(shapes.find(shape => shape.kind === 'now'), { kind: 'now', mark: 1, x: 90, to: 70, paint: 'primary' })
  assert.equal(shapes[0].d, 'M0 70 L60 20 L120 70')
})

test('outside the day there is no now: a day still to come is whole, a day that is over is all past', () => {
  const kinds = at => chartGeometry(dayChart([curve, { type: 'now', paint: 'primary' }]), hours([10, 20, 10]), { width: 120, height: 100 }, at).shapes
  assert.deepEqual(kinds(Date.parse(iso(-5))).map(shape => [shape.kind, shape.faintTo]), [['path', undefined]])
  assert.deepEqual(kinds(Date.parse(iso(500))).map(shape => [shape.kind, shape.faintTo]), [['path', 120]])
})

test('the dot sits on the smooth curve, not on the straight line between two hours', () => {
  const points = [[0, 0], [10, 0], [20, 30], [30, 30]]
  assert.deepEqual(pointAt(points, 15), [15, 15])
  assert.deepEqual(pointAt(points, 15, true), [15, 15])
  const early = pointAt(points, 12, true)[1]
  assert.ok(early > 0 && early < 6, `eases away from the flat stretch: ${early}`)
  assert.deepEqual(pointAt(points, 10, true), [10, 0])
  assert.equal(pointAt(points, 31, true), undefined)
})

test('a change of scale moves a line within the room it keeps above', () => {
  const view = { width: 100, height: 100, head: 20 }
  const { to } = rescale({ ...view, y: [0, 10] }, { ...view, y: [0, 20] })
  // 10 was at the top of the scale, y = 20; on the new scale it is halfway, y = 70.
  const [, shift, scale] = /translate\([^,]+, ([-\d.]+)px\) scale\([^,]+, ([-\d.]+)\)/.exec(to)
  assert.equal(20 * Number(scale) + Number(shift), 70)
})

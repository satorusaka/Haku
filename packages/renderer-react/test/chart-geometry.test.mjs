import test from 'node:test'
import assert from 'node:assert/strict'
import { checkHistory } from '@haku/contracts/v3'
import { bandEdge, chartGeometry, linearDomain, linearScale, niceStep, rescale, timeScale } from '../src/v3/chart-geometry.ts'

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
  assert.deepEqual(shapes[1], { kind: 'rule', mark: 1, y: 0, paint: 'secondary', label: '120', offScale: 'above' })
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
    marks: [{ type: 'bar', source: 'e', x: 'start', x2: 'end', y: 'delta', baseline: 0, paint: 'secondary', currentPaint: 'accent' }], summary: 'sum' }
  const drawn = chartGeometry(chart, { e: { items: data.buckets, report: data } }, { width: 210, height: 100 }, Date.parse(iso(205)))
  const y = drawn.y, shapes = drawn.shapes.filter(s => s.kind === 'rect')
  assert.deepEqual(drawn.shapes[0], { kind: 'unknown', mark: -1, x: 120, width: 60 })
  assert.deepEqual(y.domain, [0, 2.5], 'span 2 over 4 intervals steps by 0.5; the max sits on a step, so it moves out one')
  assert.deepEqual(shapes.map(s => [s.x, s.width, Math.round(s.height * 100) / 100, s.paint]), [
    [0, 60, 40, 'secondary'], [60, 60, 80, 'secondary'], [180, 30, 20, 'accent'],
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

test('bar opacity dims past buckets only, and tiny non-zero buckets keep a visible height', () => {
  const hour = (h, delta, partial = false) => ({ start: iso(h * 60), end: iso(h * 60 + 60), delta, partial, reset: false })
  const data = report('delta', 'buckets', [hour(0, 100), hour(1, 0), hour(2, 0.01), { ...hour(3, 0.01, true), end: iso(210) }], 210, { resolution: 'hour' })
  const chart = { type: 'chart', sources: { e: { ref: 'e.buckets' } }, scales: { x: { kind: 'time', domain: 'window' }, y: { kind: 'linear', domain: 'includeZero' } },
    marks: [{ type: 'bar', source: 'e', x: 'start', x2: 'end', y: 'delta', baseline: 0, paint: 'secondary', opacity: 0.4, currentPaint: 'accent' }], summary: 'sum' }
  const shapes = chartGeometry(chart, { e: { items: data.buckets, report: data } }, { width: 210, height: 100 }, Date.parse(iso(205))).shapes.filter(s => s.kind === 'rect')
  assert.deepEqual(shapes.map(s => [Math.round(s.height * 100) / 100, s.opacity ?? null, !!s.current]), [[100 * 100 / 150, 0.4, false], [0, 0.4, false], [1, 0.4, false], [2, null, true]].map(([h, o, c]) => [Math.round(h * 100) / 100, o, c]))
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
  const { timeDomain } = await import('../src/v3/chart-geometry.ts')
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
  const { columnCount } = await import('../src/v3/model.ts')
  assert.equal(columnCount(300, 44, 4, 12), 6)
  assert.equal(columnCount(20, 44, 4, 12), 1)
  assert.equal(columnCount(2000, 44, 4, 12), 12)
})

test('a monotone curve passes through every point and never overshoots a segment (HAK-458)', async () => {
  const { monotonePath } = await import('../src/v3/chart-geometry.ts')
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

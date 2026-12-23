import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { JSDOM } from 'jsdom'
import { expandEntries } from '../src/widgets/chart-entries.ts'
import { entriesInput, entryResource } from '../src/widgets/list-entries.ts'
import { tileStatus } from '../src/widgets/model.ts'
import grid from '../../../examples/widgets/switch-grid.ts'

// Node strips types from .ts only; the renderer's .tsx modules load through esbuild (tsx-hooks.mjs).
register('./tsx-hooks.mjs', import.meta.url)
const { chartSources } = await import('../src/widgets/chart-renderer.tsx')

// HAK-481 and HAK-482: a list input's entries in repeats, charts and per-entry controls.
const entry = (index, extra = {}) => ({ key: 'r' + index, name: 'Room ' + index, color: ['amber', 'blue', 'red'][index], index, availability: 'ready', ...extra })

test('an entry reads as a resource of its own, with its own grants', () => {
  const list = { id: 'r0,r1', label: '', capability: 'light.power.v1', availability: 'ready', complete: true, actions: ['setPower'],
    report: { entries: [{ isOn: true, entry: entry(0) }, { entry: entry(1, { availability: 'unavailable' }) }] }, entryActions: { r0: ['setPower'] } }
  assert.equal(entriesInput(grid, 'lights.entries'), 'lights')
  assert.equal(entriesInput(grid, 'lights.entries.0'), undefined)
  const first = entryResource(list, list.report.entries[0])
  assert.deepEqual([first.id, first.availability, first.actions, first.report.isOn], ['r0', 'ready', ['setPower'], true])
  const second = entryResource(list, list.report.entries[1])
  assert.deepEqual([second.availability, second.actions], ['unavailable', []])
  assert.equal(entryResource({ ...list, availability: 'loading' }, list.report.entries[0]).availability, 'loading')
  // A history list's freshness is each entry's own: the list itself is never stale for lacking a freshUntil.
  const manifest = { inputs: { t: { capability: 'history.sample.v1', multiple: {}, history: { window: '6h', resolution: 'raw', maxItems: 10 } } } }
  assert.equal(tileStatus(manifest, { t: { ...list, capability: 'history.sample.v1' } }, Date.now()).stale, false)
})

const history = (value, unit = '°C') => ({ kind: 'sample', metric: 't', unit, zone: 'UTC', window: { start: '2026-12-12T00:00:00Z', end: '2026-12-12T06:00:00Z' },
  resolution: 'raw', maxItems: 10, coverage: [{ start: '2026-12-12T00:00:00Z', end: '2026-12-12T06:00:00Z' }], gaps: [],
  asOf: '2026-12-12T06:00:00Z', generatedAt: '2026-12-12T06:00:00Z', freshUntil: '2026-12-12T06:05:00Z', revision: '1',
  samples: [{ at: '2026-12-12T01:00:00Z', value }, { at: '2026-12-12T05:00:00Z', value: value + 1 }] })

test('a chart source with each draws one series per entry, in the entry colour, named by the entry', () => {
  const chart = { type: 'chart', sources: { t: { ref: 't.entries', each: 'samples' } }, scales: { x: { kind: 'time', domain: 'window' }, y: { kind: 'linear', domain: 'fit', unit: '°C' } },
    marks: [{ type: 'line', source: 't', x: 'at', y: 'value', paint: 'entry' }, { type: 'rule', axis: 'y', value: 20, paint: 'secondary' }], legend: 'latest', summary: 'compare' }
  const list = { id: 'r0,r1,r2', label: '', capability: 'history.sample.v1', availability: 'ready', complete: true, actions: [],
    report: { entries: [{ ...history(20), entry: entry(0) }, { ...history(18), entry: entry(1) }, { entry: entry(2, { availability: 'unavailable' }) }] } }
  const expanded = expandEntries(chart, { t: list }, { t: 10 }, 'dark')
  assert.deepEqual(Object.keys(expanded.chart.sources), ['t#0', 't#1'])
  assert.deepEqual(expanded.chart.marks.map(mark => [mark.type, mark.source, mark.paint]), [['line', 't#0', 'entry#0'], ['line', 't#1', 'entry#1'], ['rule', undefined, 'secondary']])
  assert.deepEqual(expanded.labels, { 't#0': 'Room 0', 't#1': 'Room 1' })
  assert.equal(expanded.paints['entry#1'], '#5ebcfd')
  const resolved = chartSources(expanded.chart, expanded.resources, expanded.limits)
  assert.equal(resolved.failed, undefined)
  assert.deepEqual(resolved.sources['t#1'].items.map(item => item.value), [18, 19])
  assert.equal(resolved.sources['t#1'].report.unit, '°C')
  // No each: the chart is drawn as written.
  const plain = { ...chart, sources: { t: { ref: 't.samples' } } }
  assert.equal(expandEntries(plain, {}).chart, plain)
  // A category chart names the entries as its items.
  const bars = chartSources({ ...chart, sources: { b: { ref: 'b.entries' } } }, { b: { ...list, capability: 'sensor.number.v1', report: { entries: [{ value: 80, entry: entry(0) }] } } })
  assert.deepEqual(bars.sources.b.items.map(item => [item.value, item.entry.name]), [[80, 'Room 0']])
})

test('a switch in each cell of a list input acts on its own entry and keeps its own state', async () => {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { pretendToBeVisual: true })
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, getComputedStyle: dom.window.getComputedStyle,
    ResizeObserver: class { observe() {} disconnect() {} unobserve() {} }, IS_REACT_ACT_ENVIRONMENT: true })
  globalThis.requestAnimationFrame ??= callback => setTimeout(() => callback(Date.now()), 16)
  globalThis.cancelAnimationFrame ??= id => clearTimeout(id)
  const React = await import('react')
  const { createRoot } = await import('react-dom/client')
  const { Widget } = await import('../src/widgets/index.tsx')
  const sent = []
  const report = { entries: [{ isOn: true, entry: entry(0) }, { isOn: false, entry: entry(1) }, { entry: entry(2, { availability: 'unavailable' }) }] }
  const resources = { lights: { id: 'r0,r1,r2', label: '', capability: 'light.power.v1', report, availability: 'ready', complete: true,
    actions: ['setPower'], entryActions: { r0: ['setPower'], r1: ['setPower'] }, policies: { setPower: [{ send: 'release', feedback: 'confirmed' }] }, minIntervalMs: 0 } }
  const root = createRoot(document.getElementById('root'))
  await React.act(async () => root.render(React.createElement(Widget, { manifest: grid, footprint: '4x2', resources,
    env: { active: true }, onIntent: async intent => { sent.push(intent); await new Promise(() => {}) } })))
  const switches = [...document.querySelectorAll('[role="switch"]')]
  assert.equal(switches.length, 3)
  // The offline light's switch is blocked; the others are live.
  assert.deepEqual(switches.map(item => item.getAttribute('aria-disabled')), [null, null, 'true'])
  await React.act(async () => { switches[1].click() })
  await React.act(async () => new Promise(resolve => setTimeout(resolve, 20)))
  assert.deepEqual(sent, [{ input: 'lights', action: 'setPower', args: { isOn: true }, entry: 'r1' }])
  // Only the pressed cell waits for its light.
  assert.deepEqual(switches.map(item => item.getAttribute('data-pending')), ['false', 'true', 'false'])
  await React.act(async () => root.unmount())
})

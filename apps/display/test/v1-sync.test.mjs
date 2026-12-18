import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { v1Sync } from '../src/v1Sync.ts'

const tick = () => new Promise(resolve => setImmediate(resolve))
const syncFrame = (revisionId, projectionVersion = 0) => ({ type: 'sync', revisionId, projectionVersion })
const stateFrame = (revisionId, projectionVersion, widgets) => ({ type: 'state', revisionId, projectionVersion, widgets })
const snapshot = (revisionId, projectionVersion, widgets = []) => ({ revisionId, projectionVersion, widgets, navigation: null })

function fixture() {
  const views = []
  const loads = []
  let failures = 0
  let loadings = 0
  const sync = v1Sync({
    load(revisionId, signal) {
      const result = Promise.withResolvers()
      loads.push({ revisionId, signal, ...result })
      return result.promise
    },
    loading() { loadings++ },
    failed() { failures++ },
    apply(view) { views.push(view) },
  })
  return { sync, views, loads, failures: () => failures, loadings: () => loadings }
}

test('v1 display synchronization combines the published revision with only its newest projection', async () => {
  const { sync, views, loads } = fixture()
  const previous = randomUUID()
  const current = randomUUID()
  sync.receive(syncFrame(previous, 10))
  sync.receive(syncFrame(current, 11))
  assert.equal(loads[0].signal.aborted, true)
  sync.receive(stateFrame(current, 13, ['new']))
  sync.receive(stateFrame(current, 12, ['old']))
  sync.receive(stateFrame(previous, 40, ['wrong revision']))
  loads[0].resolve(snapshot(previous, 10))
  loads[1].resolve(snapshot(current, 11))
  await tick()
  assert.deepEqual(views, [snapshot(current, 13, ['new'])])
  sync.receive(stateFrame(current, 12, ['older']))
  assert.equal(views.length, 1)
  sync.receive(stateFrame(current, 14, ['current']))
  assert.deepEqual(views.at(-1), snapshot(current, 14, ['current']))
  sync.receive(syncFrame(previous, 15))
  sync.receive(stateFrame(current, 20, ['superseded']))
  assert.deepEqual(views.at(-1), snapshot(current, 14, ['current']))
})

test('v1 display synchronization reloads the same revision, fences stale loads, and resets across a connection', async () => {
  const { sync, views, loads, failures } = fixture()
  const revision = randomUUID()
  sync.receive(syncFrame(revision, 5))
  loads[0].resolve(snapshot(revision, 4))
  await tick()
  assert.equal(failures(), 1)

  sync.receive(syncFrame(revision, 5))
  loads[1].resolve(snapshot(revision, 6))
  await tick()
  sync.receive(syncFrame(revision, 6))
  assert.equal(loads[2].revisionId, revision)
  sync.stop()
  assert.equal(loads[2].signal.aborted, true)
  loads[2].resolve(snapshot(revision, 7))
  await tick()
  assert.equal(views.length, 1)

  sync.receive(syncFrame(revision, 1))
  loads[3].resolve(snapshot(revision, 1))
  await tick()
  assert.deepEqual(views.at(-1), snapshot(revision, 1))
  sync.receive(syncFrame(null))
  assert.equal(views.at(-1), null)
})

test('v1 display synchronization marks state-frame merges as not fresh, so they never carry navigation', async () => {
  const applied = []
  const loads = []
  const sync = v1Sync({
    load(revisionId) {
      const result = Promise.withResolvers()
      loads.push(result)
      return result.promise
    },
    loading() {},
    failed() {},
    apply(view, fresh) { applied.push({ view, fresh }) },
  })
  const revision = randomUUID()
  sync.receive(syncFrame(revision, 1))
  loads[0].resolve(snapshot(revision, 1))
  await tick()
  assert.deepEqual(applied.map(item => item.fresh), [true])
  // Smart rotate moves the display with a navigation frame; the cached snapshot still says navigation null.
  sync.receive(stateFrame(revision, 2, ['playing']))
  assert.deepEqual(applied.map(item => item.fresh), [true, false])
  assert.equal(applied.at(-1).view.navigation, null)
})

test('a sync for the revision on screen reloads without marking the display loading', async () => {
  // Leaving a Smart rotate page ends the rotation, and the server sends a sync for the revision already shown.
  const { sync, views, loads, loadings } = fixture()
  sync.receive(syncFrame('r1', 3))
  loads[0].resolve(snapshot('r1', 3))
  await tick()
  assert.equal(loadings(), 1)
  sync.receive(syncFrame('r1', 3))
  assert.equal(loadings(), 1)
  loads[1].resolve(snapshot('r1', 3, ['quiet']))
  await tick()
  assert.equal(views.length, 2)
  assert.deepEqual(views[1].widgets, ['quiet'])
})

test('a sync for a new revision still marks loading', async () => {
  const { sync, loads, loadings } = fixture()
  sync.receive(syncFrame('r1', 3))
  loads[0].resolve(snapshot('r1', 3))
  await tick()
  sync.receive(syncFrame('r2', 0))
  assert.equal(loadings(), 2)
})

test('v1 display synchronization puts a group\'s shared members back into the widgets bound to it', async () => {
  const { sync, views, loads } = fixture()
  const revisionId = randomUUID()
  const group = randomUUID()
  const configuration = { pages: [{ widgets: [{ id: 'w1', definitionId: 'switch', bindings: { power: group } }] }] }
  const definitions = [{ definitionId: 'switch', package: { inputs: { power: { capability: 'control.power.v1' } } } }]
  const members = on => ({ total: 2, on, items: [] })
  const widgets = isOn => [{ instanceId: 'w1', inputs: { power: { availability: 'ready', receivedAt: '2026-12-10T00:00:00.000Z', value: { isOn } } }, availableActions: [] }]
  sync.receive(syncFrame(revisionId, 1))
  loads[0].resolve({ ...snapshot(revisionId, 1, widgets(false)), configuration, definitions, members: { [group]: members(0) } })
  await tick()
  assert.deepEqual(views.at(-1).widgets[0].inputs.power.value, { isOn: false, members: members(0) })
  assert.equal(Object.hasOwn(views.at(-1), 'members'), false)
  sync.receive({ ...stateFrame(revisionId, 2, widgets(true)), members: { [group]: members(2) } })
  assert.deepEqual(views.at(-1).widgets[0].inputs.power.value, { isOn: true, members: members(2) })
})

test('v1 display synchronization keeps every icon drawing a snapshot and its state frames carried', async () => {
  const { sync, views, loads } = fixture()
  const revision = randomUUID()
  const drawing = name => ({ regular: [`M${name}`], fill: [`M${name}`] })
  sync.receive(syncFrame(revision, 1))
  sync.receive({ ...stateFrame(revision, 2, ['a']), icons: { eco: drawing('eco') } })
  sync.receive({ ...stateFrame(revision, 3, ['b']), icons: { home: drawing('home') } })
  loads[0].resolve({ ...snapshot(revision, 1), icons: { lightbulb: drawing('lightbulb') } })
  await tick()
  assert.deepEqual(Object.keys(views.at(-1).icons).sort(), ['eco', 'home', 'lightbulb'])
  assert.deepEqual(views.at(-1).widgets, ['b'])
  sync.receive({ ...stateFrame(revision, 4, ['c']), icons: { bed: drawing('bed') } })
  assert.deepEqual(Object.keys(views.at(-1).icons).sort(), ['bed', 'eco', 'home', 'lightbulb'])
  sync.receive(stateFrame(revision, 5, ['d']))
  assert.deepEqual(Object.keys(views.at(-1).icons).sort(), ['bed', 'eco', 'home', 'lightbulb'])
})

test('a state frame keeps the earlier object for every widget whose state did not change', async () => {
  const { sync, views, loads } = fixture()
  const revision = randomUUID()
  const widget = (instanceId, value) => ({ instanceId, inputs: { now: { availability: 'ready', value } }, availableActions: [] })
  sync.receive(syncFrame(revision, 1))
  loads[0].resolve(snapshot(revision, 1, [widget('a', 1), widget('b', 1)]))
  await tick()
  sync.receive(stateFrame(revision, 2, [widget('a', 1), widget('b', 2)]))
  const [first, second] = views
  assert.equal(second.widgets[0], first.widgets[0])
  assert.notEqual(second.widgets[1], first.widgets[1])
  assert.equal(second.widgets[1].inputs.now.value, 2)
  // Nothing changed: the same list comes back.
  sync.receive(stateFrame(revision, 3, [widget('a', 1), widget('b', 2)]))
  assert.equal(views[2].widgets, second.widgets)
})

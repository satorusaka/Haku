import assert from 'node:assert/strict'
import test from 'node:test'
import 'fake-indexeddb/auto'
import state from '../../../packages/fixture/src/light-state.json' with { type: 'json' }
import { displayFixture } from '../../../packages/fixture/src/data.ts'
import { clearDisplay, identifyDisplay, loadDisplay, saveDisplay } from '../src/cache.ts'
import { revisionSync, staleWidgets } from '../src/revisionSync.ts'

const { displayId } = displayFixture
const configFor = (revisionId) => ({ ...displayFixture, revisionId })
const frame = (revisionId, seq, widgets = [state]) => ({ version: 1, seq, type: 'display.state', revisionId, widgets })
const tick = () => new Promise((resolve) => setImmediate(resolve))

test('loads the newest revision atomically and discards superseded or disconnected fetches', async () => {
  const queued = new Map()
  const applied = []
  const sync = revisionSync({
    displayId,
    load: (id, signal) => new Promise((resolve) => queued.set(id, { signal, resolve })),
    apply: (view) => applied.push(view), loading() {}, failed: () => assert.fail('Unexpected sync error'),
  })
  sync.seed(configFor('A'))
  sync.receive(frame('A', 1))
  sync.receive(frame('B', 2))
  sync.receive(frame('C', 3))
  const latest = { ...state, powerAllowed: false }
  sync.receive(frame('C', 4, [latest]))
  assert.equal(queued.get('B').signal.aborted, true)
  queued.get('C').resolve(configFor('C'))
  await tick()
  queued.get('B').resolve(configFor('B'))
  await tick()
  sync.receive(frame('D', 5))
  sync.stop()
  assert.equal(queued.get('D').signal.aborted, true)
  queued.get('D').resolve(configFor('D'))
  await tick()
  assert.deepEqual(applied, [
    { config: configFor('A'), widgets: [state] }, { config: configFor('C'), widgets: [latest] },
  ])
})

test('offline records are scoped to a display and pairing and cannot be rewritten after revocation', async () => {
  const view = { config: displayFixture, widgets: [state, { ...state, instanceId: 'other-widget' }] }
  await identifyDisplay(displayId, 'old-browser')
  await saveDisplay('old-browser', view)
  assert.equal(await loadDisplay('other-display'), undefined)
  const offline = await loadDisplay(displayId)
  assert.equal(offline.pairingId, 'old-browser')
  assert.deepEqual(staleWidgets(offline.widgets), [{ ...state, powerAllowed: false, light: { ...state.light, availability: 'stale' } }])

  await identifyDisplay(displayId, 'replacement')
  await saveDisplay('old-browser', view)
  assert.equal(await loadDisplay(displayId), undefined)
  await saveDisplay('replacement', view)
  await clearDisplay('old-browser')
  assert.equal((await loadDisplay(displayId)).pairingId, 'replacement')
  await saveDisplay('replacement', { ...view, widgets: [{ ...state, light: { availability: 'unavailable', report: null } }] })
  assert.equal((await loadDisplay(displayId)).widgets[0].light.availability, 'stale')
  assert.equal((await loadDisplay(displayId)).widgets[0].light.report.isOn, state.light.report.isOn)
  await saveDisplay('replacement', { config: configFor('new-revision'), widgets: [{ ...state, light: { availability: 'unavailable', report: null } }] })
  assert.equal((await loadDisplay(displayId)).widgets[0].light.report, null)
  await clearDisplay('replacement')
  await saveDisplay('replacement', view)
  assert.equal(await loadDisplay(displayId), undefined)
})

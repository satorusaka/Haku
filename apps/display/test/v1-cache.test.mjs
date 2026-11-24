import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import 'fake-indexeddb/auto'
import { referenceProfile } from '@haku/contracts'
import { clearDisplay, createCacheAccess, identifyDisplay, loadDisplay } from '../src/cache.ts'
import { clearV1Display, identifyV1Display, loadV1Display, saveV1Display } from '../src/v1Cache.ts'

test('the v1 offline cache is separate from preview and cannot restore control or navigation authority', async () => {
  const identity = { displayId: randomUUID(), pairingId: randomUUID() }
  const timestamp = new Date().toISOString()
  const revisionId = randomUUID()
  const snapshot = {
    revisionId, projectionVersion: 2, definitions: [],
    configuration: { formatVersion: 1, defaultOrientation: 'landscape', profiles: { landscape: referenceProfile },
      pages: [], pageOrder: [], homePageId: null },
    widgets: [{ instanceId: randomUUID(), inputs: { light: { availability: 'ready', value: { isOn: true }, receivedAt: timestamp } },
      availableActions: [{ inputKey: 'light', action: 'setPower' }] }],
    navigation: { revisionId, navigationId: randomUUID(), pageId: 'target', returnPageId: 'home', expiresAt: timestamp },
  }
  await clearDisplay()
  await clearV1Display()
  await identifyDisplay(identity.displayId, 'preview')
  await identifyV1Display(identity)
  await saveV1Display(identity, snapshot)
  const saved = await loadV1Display(identity.displayId)
  assert.equal(saved.pairingId, identity.pairingId)
  assert.equal(saved.snapshot.revisionId, snapshot.revisionId)
  assert.equal(saved.snapshot.navigation, null)
  assert.deepEqual(saved.snapshot.widgets[0].availableActions, [])
  assert.equal(saved.snapshot.widgets[0].inputs.light.availability, 'stale')
  assert.equal(snapshot.widgets[0].inputs.light.availability, 'ready')
  assert.equal(await loadDisplay(identity.displayId), undefined)
  assert.equal(await loadV1Display(randomUUID()), undefined)

  const { availableActions, ...widget } = snapshot.widgets[0]
  const legacy = { ...snapshot, widgets: [{ ...widget, grantedActions: availableActions }] }
  await createCacheAccess('haku-display-v1')('readwrite', store => store.put({ ...identity, snapshot: legacy }, 'active'))
  const upgraded = await loadV1Display(identity.displayId)
  assert.deepEqual(upgraded.snapshot.widgets[0].availableActions, [])
  assert.equal(upgraded.snapshot.widgets[0].inputs.light.availability, 'stale')

  await clearV1Display(identity.pairingId)
  await saveV1Display(identity, snapshot)
  assert.equal(await loadV1Display(identity.displayId), undefined)
  const replaced = { ...identity, pairingId: randomUUID() }
  await identifyV1Display(replaced)
  await saveV1Display(identity, snapshot)
  assert.equal(await loadV1Display(identity.displayId), undefined)
  await saveV1Display(replaced, snapshot)
  assert.equal((await loadV1Display(identity.displayId)).pairingId, replaced.pairingId)
})

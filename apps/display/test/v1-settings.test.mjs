import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { RequestError } from '@haku/browser'
import { defaultDisplaySettings } from '@haku/contracts'
import { createV1SettingsStore, readLegacySettings } from '../src/v1-settings.ts'

function memoryStorage(entries = {}) {
  const map = new Map(Object.entries(entries))
  return { map, getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, value), removeItem: key => map.delete(key) }
}
const runtime = (version, settings = defaultDisplaySettings) => ({
  version, householdVersion: 1, settings, pin: null, schedule: { source: 'custom', timeZone: 'UTC', days: [] },
})

test('old local values are imported once, then removed', async () => {
  const id = randomUUID()
  const storage = memoryStorage({ [`haku-brightness:${id}`]: '70', [`haku-fill:${id}`]: 'screen', [`haku-idle-return:${id}`]: '7', 'other': 'x' })
  assert.deepEqual(readLegacySettings(storage, id), { brightness: 70 })
  const calls = []
  const api = {
    importSettings: async local => { calls.push(['import', local]); return runtime(1, { ...defaultDisplaySettings, ...local }) },
    settings: async () => { calls.push(['read']); return runtime(1) },
  }
  const store = createV1SettingsStore(id, { api, storage })
  await store.refresh()
  assert.deepEqual(calls, [['import', { brightness: 70 }]])
  assert.equal(store.getSnapshot().settings.brightness, 70)
  assert.equal(storage.map.has(`haku-brightness:${id}`), false)
  assert.equal(storage.map.has(`haku-fill:${id}`), false)
  assert.equal(storage.map.get('other'), 'x')
  await store.refresh()
  assert.deepEqual(calls.at(-1), ['read'])
  // The saved copy is what a reload shows offline.
  const offline = createV1SettingsStore(id, { api: { settings: () => Promise.reject(new Error('offline')) }, storage })
  assert.equal(offline.getSnapshot().runtime.version, 1)
  await offline.refresh()
  assert.equal(offline.getSnapshot().runtime.version, 1)
})

test('settings frames read again only when a version moved', async () => {
  let reads = 0
  const store = createV1SettingsStore(randomUUID(), { api: { settings: async () => { reads++; return runtime(3) } }, storage: memoryStorage() })
  await store.changed({ version: 3, householdVersion: 1 })
  assert.equal(reads, 1)
  await store.changed({ version: 3, householdVersion: 1 })
  assert.equal(reads, 1)
  await store.changed({ version: 3, householdVersion: 2 })
  assert.equal(reads, 2)
  await store.changed({ version: 3, householdVersion: 1, photosVersion: 'a' })
  assert.equal(reads, 3, 'new photos')
})

test('a change saved meanwhile in Studio is read, and the display’s change applied over it', async () => {
  let server = runtime(1)
  const saves = []
  const api = {
    settings: async () => server,
    saveSettings: async (expectedVersion, settings) => {
      saves.push(expectedVersion)
      if (expectedVersion !== server.version) throw new RequestError(409, { code: 'SETTINGS_CHANGED', message: 'Changed' })
      server = runtime(server.version + 1, settings)
      return server
    },
  }
  const store = createV1SettingsStore(randomUUID(), { api, storage: memoryStorage() })
  await store.refresh()
  server = runtime(2, { ...defaultDisplaySettings, lowPower: true })
  const saving = store.save({ brightness: 50 })
  assert.equal(store.getSnapshot().settings.brightness, 50)
  assert.equal(store.getSnapshot().saving, true)
  await saving
  assert.deepEqual(saves, [1, 2])
  assert.equal(store.getSnapshot().runtime.version, 3)
  assert.equal(store.getSnapshot().settings.brightness, 50)
  assert.equal(store.getSnapshot().settings.lowPower, true)
  assert.equal(store.getSnapshot().saving, false)
})

test('a failed save goes back to the saved settings and says why', async () => {
  const api = { settings: async () => runtime(1), saveSettings: async () => { throw new RequestError(422, { code: 'INVALID_SETTINGS', message: 'Pick a widget.' }) } }
  const store = createV1SettingsStore(randomUUID(), { api, storage: memoryStorage() })
  await store.refresh()
  await store.save({ brightness: 50 })
  assert.equal(store.getSnapshot().settings.brightness, defaultDisplaySettings.brightness)
  assert.equal(store.getSnapshot().error, 'Pick a widget.')
})

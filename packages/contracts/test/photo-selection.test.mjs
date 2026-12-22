// The Photos background and its photo selection (HAK-543).
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { v1BackgroundSchema } from '@haku/contracts'

const integrationId = randomUUID()
const album = { kind: 'album', id: 'a1', label: 'Holidays 2025' }
const photos = (source = {}, rest = {}) => ({ type: 'photos', source: { integrationId, show: 'collections', picks: [album], ...source }, ...rest })
const accepts = value => v1BackgroundSchema.safeParse(value).success

test('a Photos background fills in how it plays', () => {
  assert.deepEqual(v1BackgroundSchema.parse(photos()), {
    ...photos(), order: 'shuffle', interval: 300, orientation: 'match', dim: 0, blur: 0,
  })
})

test('a background shows collections or chosen photos, never both', () => {
  assert.ok(accepts(photos({ picks: [album, { kind: 'favourites', label: 'Favourites' }] })))
  assert.ok(accepts(photos({ show: 'photos', picks: [{ kind: 'photo', id: 'p1' }] })))
  assert.ok(!accepts(photos({ picks: [album, { kind: 'photo', id: 'p1', label: 'One' }] })))
  assert.ok(!accepts(photos({ show: 'photos', picks: [album] })))
  assert.ok(!accepts(photos({ show: 'photos', picks: [{ kind: 'photo' }] })), 'a chosen photo names the photo')
  assert.ok(!accepts(photos({ picks: [{ kind: 'album', id: 'a1' }] })), 'Studio shows a collection by its label')
  assert.ok(!accepts(photos({ picks: [] })))
  assert.ok(!accepts(photos({ picks: [album, { ...album, label: 'Again' }] })), 'each once')
})

test('photos change every 30 seconds to a day', () => {
  assert.ok(accepts(photos({}, { interval: 30 })))
  assert.ok(accepts(photos({}, { interval: 86_400 })))
  assert.ok(!accepts(photos({}, { interval: 29 })))
  assert.ok(!accepts(photos({}, { interval: 86_401 })))
})

import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { referenceProfile } from '@haku/contracts'
import { authoringV1, studioDraftFromV1, studioDraftToV1 } from '../src/authoringV1.ts'

function setup() {
  const light = randomUUID()
  const id = randomUUID()
  const resource = randomUUID()
  const configuration = {
    formatVersion: 1, defaultOrientation: 'landscape', profiles: { landscape: referenceProfile },
    homePageId: 'home', pageOrder: ['home'],
    pages: [{ id: 'home', name: 'Home', background: null, widgets: [{
      id, definitionId: light, settings: { label: 'Kitchen light' }, bindings: { light: resource },
    }], layouts: { landscape: { type: 'grid', placements: [{ instanceId: id, col: 2, row: 0, cols: 2, rows: 2 }] } } }],
  }
  return { configuration, light }
}

test('Studio preserves an editable v1 publication and refuses to truncate unsupported widgets', () => {
  const { configuration, light } = setup()
  const draft = studioDraftFromV1(configuration, light)
  assert.equal(draft.pages[0].title, 'Home')
  assert.deepEqual(studioDraftToV1(draft, light), configuration)

  const unsupported = structuredClone(configuration)
  unsupported.pages[0].widgets[0].definitionId = randomUUID()
  assert.throws(() => studioDraftFromV1(unsupported, light), { status: 422 })
  unsupported.pages[0].widgets[0].definitionId = light
  unsupported.pages[0].widgets[0].settings.vendor = 'Preserve this value'
  assert.throws(() => studioDraftFromV1(unsupported, light), { status: 422 })
})

test('Studio sends v1 draft and publication preconditions without requesting control grants', async t => {
  const { configuration, light } = setup()
  const display = randomUUID()
  const revision = randomUUID()
  const draft = studioDraftFromV1(configuration, light)
  const fetch = t.mock.method(globalThis, 'fetch', async (path, request) => {
    const body = JSON.parse(request.body)
    if (path.endsWith('/draft')) {
      assert.equal(request.method, 'PUT')
      assert.deepEqual(body, { expectedVersion: 3, configuration })
      return Response.json({ version: 4, configuration, activeRevisionId: revision })
    }
    assert.equal(request.method, 'POST')
    assert.equal(path, '/api/v1/displays/' + display + '/publications')
    assert.deepEqual(body, { expectedVersion: 4, expectedRevisionId: revision })
    return Response.json({ id: randomUUID(), displayId: display, configuration, publishedAt: new Date().toISOString() }, { status: 201 })
  })
  assert.equal((await authoringV1.save(display, 3, draft, light)).version, 4)
  assert.equal((await authoringV1.publish(display, 4, revision)).displayId, display)
  assert.equal(fetch.mock.callCount(), 2)
})

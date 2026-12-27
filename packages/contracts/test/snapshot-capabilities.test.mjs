import assert from 'node:assert/strict'
import test from 'node:test'
import { v1CapabilityListSchema, v1RuntimeSnapshotSchema } from '@haku/contracts'

const capabilities = count => Array.from({ length: count }, (_, index) => ({
  name: `example.many.kind-${index}.v1`,
  report: { type: 'object', properties: { note: { type: 'string', maxLength: 80 } }, required: ['note'] },
  actions: {},
}))

test('a display loads pages whose widgets use many extension capabilities', () => {
  const snapshot = {
    revisionId: '018f6b1e-0000-7000-8000-000000000001', projectionVersion: 1,
    configuration: { formatVersion: 1, defaultOrientation: 'landscape', profiles: {}, pages: [], pageOrder: [], homePageId: null },
    definitions: [], widgets: [], navigation: null,
  }
  for (const count of [32, 33, 300]) {
    const parsed = v1RuntimeSnapshotSchema.safeParse({ ...snapshot, capabilities: capabilities(count) })
    assert.deepEqual(parsed.error?.issues ?? [], [], `${count} capabilities`)
  }
})

test('Studio lists the capabilities of any number of installed extensions', () => {
  assert.equal(v1CapabilityListSchema.parse({ items: capabilities(300) }).items.length, 300)
})

import assert from 'node:assert/strict'
import test from 'node:test'
import {
  displayRequestCodeAlphabet, displayRequestCodeSchema, formatDisplayRequestCode, normalizeDisplayRequestCode,
  parseNotificationFeed, v1DisplayRequestApproveSchema, v1DisplayRequestCheckInSchema,
} from '../src/index.ts'

// Device-first pairing contract (HAK-404, doc 01 in P-HAK-13).

test('codes use only unambiguous characters', () => {
  for (const look of '01OIL') assert.ok(!displayRequestCodeAlphabet.includes(look))
  assert.ok(displayRequestCodeSchema.safeParse('K7Q4MX').success)
  assert.ok(!displayRequestCodeSchema.safeParse('K7Q4M0').success)
  assert.ok(!displayRequestCodeSchema.safeParse('k7q4mx').success)
})

test('typed codes normalise and show with a middle dot', () => {
  assert.equal(normalizeDisplayRequestCode(' k7q·4mx '), 'K7Q4MX')
  assert.equal(normalizeDisplayRequestCode('k7q-4mx'), 'K7Q4MX')
  assert.equal(formatDisplayRequestCode('K7Q4MX'), 'K7Q·4MX')
})

test('approval targets a new or an existing display', () => {
  const spaceId = '00000000-0000-4000-8000-000000000001'
  assert.ok(v1DisplayRequestApproveSchema.safeParse({ code: 'K7Q4MX', target: { kind: 'new', name: 'Living room', spaceId } }).success)
  assert.ok(v1DisplayRequestApproveSchema.safeParse({ code: 'K7Q4MX', target: { kind: 'existing', displayId: spaceId } }).success)
  assert.ok(!v1DisplayRequestApproveSchema.safeParse({ code: 'K7Q4MX', target: { kind: 'existing' } }).success)
})

test('check-in states', () => {
  assert.equal(v1DisplayRequestCheckInSchema.parse({ state: 'waiting', code: 'K7Q4MX', codeExpiresAt: '2026-12-18T10:00:00Z' }).state, 'waiting')
  assert.equal(v1DisplayRequestCheckInSchema.parse({ state: 'denied' }).state, 'denied')
})

test('a feed drops kinds this client does not know', () => {
  const feed = parseNotificationFeed({
    unreadCount: 1, readThrough: null,
    items: [
      { id: 'a', at: '2026-12-18T10:00:00Z', unread: true, kind: 'displayOffline', display: { id: '00000000-0000-4000-8000-000000000002', name: 'Hallway' }, lastSeenAt: '2026-12-18T09:00:00Z' },
      { id: 'b', at: '2026-12-18T10:00:00Z', unread: false, kind: 'somethingNew' },
    ],
  })
  assert.deepEqual(feed.items.map(item => item.kind), ['displayOffline'])
})

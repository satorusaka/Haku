// What the Owner approved for a connection (HAK-511): a grant only grows when they approve more, a rollback to code
// they approved needs nothing new, and a release can't send a secret they entered somewhere new.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { v1ExtensionRuntimeSchema } from '@haku/contracts'
import { grantsWidening, mergeGrant, redefinedSecrets } from '../src/v1/modules/extensions/grants.ts'

const runtime = extra => v1ExtensionRuntimeSchema.parse({ module: { path: 'm.js', sha256: 'a'.repeat(64) }, ...extra })
const arrivals = { host: 'api.example.com', purpose: 'Arrivals' }
const alerts = { host: 'alerts.example.com', purpose: 'Alerts' }

test('a grant is the union of every approved release', () => {
  const first = runtime({ network: [arrivals], sendTo: { key: ['api.example.com'] }, location: { precision: 'coarse', purpose: 'Stops' }, storageBytes: 4096 })
  const second = runtime({ network: [alerts], actions: true, location: { precision: 'precise', purpose: 'Stops' }, storageBytes: 1024 })
  const grant = mergeGrant(first, second)
  assert.deepEqual(grant.network.map(entry => entry.host), ['api.example.com', 'alerts.example.com'])
  assert.deepEqual(grant.sendTo, { key: ['api.example.com'] })
  assert.equal(grant.location.precision, 'precise')
  assert.equal(grant.storageBytes, 4096)
  assert.equal(grant.actions, true)
  // Either release is within it, so rolling back or forward asks nothing.
  const record = [{ integrationId: 'c', publisher: 'p', runtime: grant, approvedVersion: '1', approvedAt: '' }]
  assert.deepEqual(grantsWidening(record, first), [])
  assert.deepEqual(grantsWidening(record, second), [])
  assert.deepEqual(grantsWidening(record, runtime({ network: [{ host: 'new.example.com', purpose: 'x' }], storageBytes: 4096 })).map(item => item.text), ['Connects to new.example.com'])
})

test('a secret already approved for some destinations can\'t gain more', () => {
  const grant = runtime({ network: [arrivals, alerts], sendTo: { key: ['api.example.com'] } })
  assert.deepEqual(redefinedSecrets(grant, runtime({ network: [arrivals, alerts], sendTo: { key: ['api.example.com', 'alerts.example.com'] } })), ['key'])
  assert.deepEqual(redefinedSecrets(grant, runtime({ network: [arrivals, alerts], sendTo: { key: [] } })), [], 'sending it to fewer places is fine')
  assert.deepEqual(redefinedSecrets(grant, runtime({ network: [arrivals, alerts], sendTo: { other: ['alerts.example.com'] } })), [], 'a new setting is asked for anew')
})

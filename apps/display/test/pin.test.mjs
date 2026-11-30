import assert from 'node:assert/strict'
import { pbkdf2Sync, randomBytes } from 'node:crypto'
import { test } from 'node:test'
import { pinMatches } from '../src/pin.ts'

test('the display checks the PIN against the server’s PBKDF2 verifier', async () => {
  const salt = randomBytes(16)
  const verifier = { salt: salt.toString('base64url'), hash: pbkdf2Sync('2468', salt, 100_000, 32, 'sha256').toString('base64url'), iterations: 100_000 }
  assert.equal(await pinMatches('2468', verifier), true)
  assert.equal(await pinMatches('1357', verifier), false)
  assert.equal(await pinMatches('24', verifier), false)
})

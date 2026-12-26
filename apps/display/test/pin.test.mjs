import assert from 'node:assert/strict'
import { pbkdf2Sync, randomBytes } from 'node:crypto'
import { test } from 'node:test'
import { pinMatches } from '../src/pin.ts'
import { pinLayout } from '../src/pin-layout.ts'

test('the display checks the PIN against the server’s PBKDF2 verifier', async () => {
  const salt = randomBytes(16)
  const verifier = { salt: salt.toString('base64url'), hash: pbkdf2Sync('2468', salt, 100_000, 32, 'sha256').toString('base64url'), iterations: 100_000, length: 4 }
  assert.equal(await pinMatches('2468', verifier), true)
  assert.equal(await pinMatches('1357', verifier), false)
  assert.equal(await pinMatches('24', verifier), false)
})

test('the PIN still works over plain HTTP, where browsers have no crypto.subtle', async t => {
  const secure = Object.getOwnPropertyDescriptor(globalThis, 'crypto')
  Object.defineProperty(globalThis, 'crypto', { configurable: true, value: {} })
  t.after(() => Object.defineProperty(globalThis, 'crypto', secure))
  const salt = randomBytes(16)
  const verifier = { salt: salt.toString('base64url'), hash: pbkdf2Sync('2468', salt, 100_000, 32, 'sha256').toString('base64url'), iterations: 100_000, length: 4 }
  assert.equal(await pinMatches('2468', verifier), true)
  assert.equal(await pinMatches('1357', verifier), false)
})

test('the PIN page takes the display zoom where it fits and shrinks where it doesn’t', () => {
  assert.deepEqual(pinLayout({ width: 1280, height: 800 }, 1), { beside: false, scale: 1 })
  assert.deepEqual(pinLayout({ width: 1920, height: 1080 }, 1.5), { beside: false, scale: 1.5 })
  assert.deepEqual(pinLayout({ width: 800, height: 480 }, 1), { beside: true, scale: 1 })
  for (const [width, height, zoom] of [[863, 538, 1], [320, 568, 1], [844, 390, 1], [800, 480, 1.5], [480, 320, 1]]) {
    const { beside, scale } = pinLayout({ width, height }, zoom)
    const size = beside ? { width: 528, height: 324 } : { width: 256, height: 480 }
    assert.ok(size.width * scale <= width - 32 + 0.01, `${width} × ${height} wide`)
    assert.ok(size.height * scale <= height - 16 - 88 * zoom + 0.01, `${width} × ${height} tall`)
  }
})

// The settings PIN (ADR-029) is checked on the display against the PBKDF2-SHA-256 verifier the server sends, so it
// still works offline from the saved settings.

import { pbkdf2Async } from '@noble/hashes/pbkdf2.js'
import { sha256 } from '@noble/hashes/sha2.js'

type Verifier = { salt: string; hash: string; iterations: number }

function fromBase64url(value: string) {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4)
  return Uint8Array.from(atob(base64), char => char.charCodeAt(0))
}

/** Over plain HTTP (ADR-043) browsers leave out crypto.subtle, so there the display works the hash out itself. */
async function derive(pin: Uint8Array<ArrayBuffer>, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  if (!globalThis.crypto.subtle) return pbkdf2Async(sha256, pin, salt, { c: iterations, dkLen: 32 })
  const key = await crypto.subtle.importKey('raw', pin, 'PBKDF2', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256))
}

export async function pinMatches(pin: string, verifier: Verifier) {
  if (!/^\d{4,8}$/.test(pin)) return false
  const bits = await derive(new TextEncoder().encode(pin), fromBase64url(verifier.salt), verifier.iterations)
  const expected = fromBase64url(verifier.hash)
  if (bits.length !== expected.length) return false
  let difference = 0
  for (let index = 0; index < bits.length; index++) difference |= bits[index] ^ expected[index]
  return difference === 0
}

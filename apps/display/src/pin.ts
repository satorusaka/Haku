// The settings PIN (ADR-029) is checked on the display against the PBKDF2-SHA-256 verifier the server sends, so it
// still works offline from the saved settings.

type Verifier = { salt: string; hash: string; iterations: number }

function fromBase64url(value: string) {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4)
  return Uint8Array.from(atob(base64), char => char.charCodeAt(0))
}

export async function pinMatches(pin: string, verifier: Verifier) {
  if (!/^\d{4,8}$/.test(pin)) return false
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits'])
  const bits = new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: fromBase64url(verifier.salt), iterations: verifier.iterations }, key, 256))
  const expected = fromBase64url(verifier.hash)
  if (bits.length !== expected.length) return false
  let difference = 0
  for (let index = 0; index < bits.length; index++) difference |= bits[index] ^ expected[index]
  return difference === 0
}

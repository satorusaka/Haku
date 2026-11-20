import { createHash, generateKeyPairSync, randomUUID, sign } from 'node:crypto'
import assert from 'node:assert/strict'

export function fakeOidcIssuer() {
  const issuer = 'https://issuer.test'
  const clientId = 'haku-test'
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const metadata = {
    issuer,
    authorization_endpoint: issuer + '/authorize',
    token_endpoint: issuer + '/token',
    jwks_uri: issuer + '/jwks',
    response_types_supported: ['code'],
    subject_types_supported: ['public'],
    code_challenge_methods_supported: ['S256'],
    id_token_signing_alg_values_supported: ['RS256'],
    token_endpoint_auth_methods_supported: ['client_secret_post'],
  }
  const pendingCodes = new Map()
  let offline = false

  function callback(redirectUrl, { subject = 'household-owner', wrongNonce = false, wrongState = false, wrongSignature = false } = {}) {
    const redirect = new URL(redirectUrl)
    assert.equal(redirect.origin, issuer)
    assert.equal(redirect.searchParams.get('code_challenge_method'), 'S256')
    const code = randomUUID()
    pendingCodes.set(code, {
      nonce: wrongNonce ? 'invalid-nonce' : redirect.searchParams.get('nonce'),
      challenge: redirect.searchParams.get('code_challenge'),
      redirectUri: redirect.searchParams.get('redirect_uri'),
      subject,
      wrongSignature,
    })
    return '/auth/oidc/callback?' + new URLSearchParams({
      code, state: wrongState ? 'invalid-state' : redirect.searchParams.get('state'),
    })
  }

  const encode = item => Buffer.from(JSON.stringify(item)).toString('base64url')
  const providerFetch = async (input, request) => {
    if (offline) throw new Error('simulated provider outage')
    const url = new URL(input)
    assert.equal(url.origin, issuer)
    if (url.pathname === '/.well-known/openid-configuration') return Response.json(metadata)
    if (url.pathname === '/jwks') return Response.json({ keys: [
      { ...publicKey.export({ format: 'jwk' }), kid: 'test-key', alg: 'RS256', use: 'sig' },
    ] })
    assert.equal(url.pathname, '/token')
    const params = new URLSearchParams(request.body)
    const code = params.get('code')
    const attempt = pendingCodes.get(code)
    pendingCodes.delete(code)
    assert.ok(attempt)
    assert.equal(params.get('redirect_uri'), attempt.redirectUri)
    assert.equal(createHash('sha256').update(params.get('code_verifier')).digest('base64url'), attempt.challenge)
    const seconds = Math.floor(Date.now() / 1000)
    const unsigned = encode({ alg: 'RS256', kid: 'test-key' }) + '.' + encode({
      iss: issuer, sub: attempt.subject, aud: clientId, iat: seconds, exp: seconds + 60, nonce: attempt.nonce,
    })
    const signature = sign('RSA-SHA256', Buffer.from(unsigned), privateKey)
    if (attempt.wrongSignature) signature[0] ^= 1
    return Response.json({ access_token: 'test-access-token', token_type: 'Bearer', id_token: unsigned + '.' + signature.toString('base64url') })
  }
  return {
    settings: { issuer, clientId, clientSecret: 'test-client-secret' },
    providerFetch,
    callback,
    setOffline: value => { offline = value },
  }
}

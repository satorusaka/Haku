import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { api, RequestError } from '@haku/browser'
import { displayV1, studioV1 } from '@haku/browser/v1'

function reply(body, status = 200, contentType = 'application/json') {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': contentType } })
}

test('browser requests preserve legacy errors and read v1 Problem Details', async t => {
  const revisionId = randomUUID()
  const requestId = randomUUID()
  const problem = {
    type: 'about:blank', title: 'Conflict', status: 409, code: 'REVISION_CHANGED', currentRevisionId: revisionId,
    requestId, issues: [{ path: '/pages/0', code: 'PAGE_UNAVAILABLE', message: 'Choose a current page.' }],
  }
  const fetch = t.mock.method(globalThis, 'fetch', async () => reply(problem, 409, 'application/problem+json; charset=utf-8'))
  await assert.rejects(displayV1.snapshot(randomUUID()), error => {
    assert.ok(error instanceof RequestError)
    assert.equal(error.status, 409)
    assert.equal(error.problem.code, 'REVISION_CHANGED')
    assert.equal(error.problem.requestId, requestId)
    assert.equal(error.problem.currentRevisionId, revisionId)
    assert.deepEqual(error.problem.issues, problem.issues)
    return true
  })
  fetch.mock.mockImplementation(async () => reply({ error: { code: 'REVISION_CHANGED', message: 'Legacy conflict.', activeRevisionId: revisionId } }, 409))
  await assert.rejects(api('/studio/example'), error => {
    assert.ok(error instanceof RequestError)
    assert.equal(error.message, 'Legacy conflict.')
    assert.equal(error.problem.activeRevisionId, revisionId)
    return true
  })
  fetch.mock.mockImplementation(async () => reply({ ...problem, status: 403 }, 409, 'application/problem+json'))
  await assert.rejects(displayV1.snapshot(randomUUID()), error => error.status === 409 && error.problem.code === 'REQUEST_FAILED')
})

test('v1 browser transport validates same-origin authentication, paging, and paired session responses', async t => {
  const id = randomUUID()
  const displayId = randomUUID()
  const session = { pairingId: randomUUID(), displayId, activeRevisionId: null }
  const account = { id, username: 'Local owner', role: 'owner', active: true, oidcLinked: false }
  const fetch = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.credentials, 'same-origin')
    assert.equal(options.cache, 'no-store')
    if (url === '/api/v1/auth/session') return reply(account)
    if (url === '/api/v1/spaces?cursor=two%20words') return reply({ items: [{ id, name: 'Home', archived: false }], nextCursor: null })
    assert.equal(url, '/api/v1/display-requests/current/claim')
    assert.equal(options.headers['x-haku-display-request'], 'fixture request secret')
    return reply(session, 201)
  })
  assert.deepEqual(await studioV1.signIn('Local owner', 'fixture password'), account)
  assert.equal((await studioV1.spaces('two words')).items[0].name, 'Home')
  assert.deepEqual(await displayV1.claim('fixture request secret'), session)
  assert.equal(fetch.mock.calls[0].arguments[1].method, 'POST')

  const redirectUrl = 'https://issuer.example/authorize'
  fetch.mock.mockImplementation(async () => reply({ redirectUrl }))
  assert.equal((await studioV1.startOidc({ intent: 'sign-in' })).redirectUrl, redirectUrl)
  fetch.mock.mockImplementation(async () => reply({ redirectUrl: 'javascript:0' }))
  await assert.rejects(studioV1.startOidc({ intent: 'sign-in' }), { status: 426 })
  fetch.mock.mockImplementation(async () => reply({ id: session.pairingId, displayId }))
  await assert.rejects(displayV1.session(), { status: 426, message: 'Reload this page to update the Haku client.' })
  fetch.mock.mockImplementation(async () => new Response('<html>old app</html>'))
  await assert.rejects(studioV1.authState(), { status: 426 })
  fetch.mock.mockImplementation(async (_url, { signal }) => { throw signal.reason })
  const signal = AbortSignal.abort(new DOMException('Requested cancellation', 'AbortError'))
  await assert.rejects(studioV1.authState(signal), { name: 'AbortError' })
})

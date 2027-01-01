import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'

const spec = JSON.parse(await readFile(new URL('../../../docs/proposals/server-v1/openapi.json', import.meta.url)))
const streams = new Set(['/api/v1/runtime/stream', '/api/v1/studio/stream'])
const publicAuthorization = 'Public'
const pairingAuthorization = 'Pairing'
const computerAuthorization = 'Extension computer'
// A picture both a paired display and Studio draw, such as an extension's own image (HAK-840).
const eitherAuthorization = 'Pairing or Human'
const securitySchemes = { [pairingAuthorization]: 'displaySession', [computerAuthorization]: 'extensionComputer' }
const humanAuthorization = new Set([
  'Owner', 'Owner or Editor in the target Space', 'Current user', 'Human',
  'Any signed-in user for active versions. Owner may also retrieve retained versions.',
])

export function collectV1Routes(server) {
  const actual = new Set()
  server.addHook('onRoute', route => {
    if (!route.url.startsWith('/api/v1/')) return
    const path = route.url.replace(/:([A-Za-z][A-Za-z0-9_]*)/g, '{$1}')
    for (const method of [route.method].flat()) {
      if (method !== 'HEAD') actual.add(method.toLowerCase() + ' ' + path)
    }
  })
  return actual
}

export async function verifyV1Authorization(server, actual, actors) {
  const routes = Object.entries(spec.paths).filter(([path]) => path.startsWith('/api/v1/'))
    .flatMap(([path, methods]) => Object.entries(methods).map(([method, operation]) => ({ method, path, operation })))
  assert.deepEqual([...actual].sort(), routes.map(({ method, path }) => method + ' ' + path).sort())
  assert.equal(new Set(routes.map(({ operation }) => operation.operationId)).size, routes.length)

  for (const { method, path, operation } of routes) {
    const label = method.toUpperCase() + ' ' + path
    const auth = operation['x-authorization']
    const known = auth === publicAuthorization || auth === eitherAuthorization || auth in securitySchemes || humanAuthorization.has(auth)
    assert.ok(known, 'Declare an authorization policy for ' + label)
    assert.deepEqual(operation.security, auth === publicAuthorization ? []
      : auth === eitherAuthorization ? [{ displaySession: [] }, { humanSession: [] }]
      : [{ [securitySchemes[auth] ?? 'humanSession']: [] }], label)
    const id = randomUUID()
    const url = path.replace(/\{[^}]+\}/g, id) + (path.endsWith('/runtime/snapshot') ? '?revisionId=' + id : '')
    const checkedBeforeAuth = {
      '/api/v1/runtime/navigation': { revisionId: id, pageId: id },
      '/api/v1/runtime/commands': {
        commandId: id, revisionId: id, instanceId: id, inputKey: 'light', action: 'setPower', args: { isOn: false },
      },
      '/api/v1/auth/oidc/unlink': { password: 'disposable-contract-test-password' },
    }
    const payload = checkedBeforeAuth[path] ?? (operation.requestBody ? {} : undefined)
    const refuse = async (actor, status, requestOrigin = actors.origin) => {
      const response = await server.inject({ method, url, payload, headers: {
        origin: requestOrigin, 'x-haku-widget-format': '1', ...(actor ? { cookie: actor } : {}),
      } })
      assert.equal(response.statusCode, status, label + ' ' + response.body)
      assert.ok(operation.responses[status], 'Document HTTP ' + status + ' for ' + label)
      assert.match(response.headers['content-type'], /^application\/problem\+json\b/, label)
      assert.equal(response.json().requestId, response.headers['x-request-id'], label)
    }

    // The socket handshake and wrong-origin, actor and protocol cases use an actual upgrade in the runtime test.
    if (streams.has(path)) continue
    if (method !== 'get') await refuse(undefined, 403, 'https://foreign-origin.test')
    if (auth === publicAuthorization) continue
    await refuse(undefined, 401)
    if (auth === eitherAuthorization) continue
    if (auth === computerAuthorization) {
      for (const actor of [actors.owner, actors.editor, actors.pairing]) await refuse(actor, 401)
    } else if (auth === pairingAuthorization) {
      await refuse(actors.owner, 401)
      await refuse(actors.editor, 401)
    } else {
      await refuse(actors.pairing, 401)
      if (auth === 'Owner') await refuse(actors.editor, 403)
    }
  }
}

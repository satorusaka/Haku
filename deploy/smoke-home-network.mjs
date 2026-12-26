// Sets Haku up over plain HTTP the way a home does (ADR-043), and prints the Owner's cookie.
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { request } from 'node:http'
import { networkInterfaces } from 'node:os'
import { WebSocket } from 'ws'
import { isPrivateAddress } from '../apps/server/src/v1/address.ts'

const port = process.env.HAKU_SMOKE_PORT
const link = new URL(process.env.HAKU_SMOKE_SETUP_LINK)
assert.equal(link.origin, 'http://localhost:' + port)
assert.equal((await fetch(link, { signal: AbortSignal.timeout(5000) })).status, 200)

const lan = Object.values(networkInterfaces()).flat()
  .find(item => item.family === 'IPv4' && !item.address.startsWith('127.') && isPrivateAddress(item.address))?.address
assert.ok(lan, 'This check needs a private IPv4 address.')

/** Fetch won't send another Host, so this goes through node:http. */
async function call(path, { host = `${lan}:${port}`, origin = 'http://' + host, body, cookie } = {}) {
  const outgoing = request({
    host: lan, port, path, method: body ? 'POST' : 'GET',
    headers: { host, origin, ...(cookie ? { cookie } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
  })
  outgoing.setTimeout(10000, () => outgoing.destroy(new Error('Haku did not answer.')))
  outgoing.end(body && JSON.stringify(body))
  const [response] = await once(outgoing, 'response')
  return { status: response.statusCode, cookie: response.headers['set-cookie']?.[0], text: (await response.toArray()).join('') }
}

const account = { code: link.hash.slice('#code='.length), username: 'home-owner', password: randomBytes(24).toString('hex') }
for (const refused of [{ origin: 'http://evil.example' }, { host: 'evil.example' }, { host: '203.0.113.9:' + port }]) {
  assert.equal((await call('/api/v1/auth/bootstrap', { ...refused, body: account })).status, 403, JSON.stringify(refused))
}
const created = await call('/api/v1/auth/bootstrap', { body: account })
assert.equal(created.status, 201, created.text)
assert.match(created.cookie, /^haku_session_http=/)
assert.doesNotMatch(created.cookie, /secure/i)
const cookie = created.cookie.split(';')[0]
assert.equal((await call('/display/shell')).status, 200)

const socket = new WebSocket(`ws://${lan}:${port}/api/v1/studio/stream`, ['haku.studio.v1'], { headers: { origin: `http://${lan}:${port}`, cookie } })
const timer = setTimeout(() => socket.terminate(), 10000)
await once(socket, 'message')
clearTimeout(timer)
socket.close()
console.log(cookie)

// Spike (HAK-87): the server side. Starts one runner process per extension and answers its requests through the
// broker. Secret values, cookies, DNS and sockets stay here.
import { fork } from 'node:child_process'
import { randomBytes, X509Certificate } from 'node:crypto'
import { lookup } from 'node:dns/promises'
import http from 'node:http'
import https from 'node:https'
import { isIP, BlockList } from 'node:net'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))

export const defaultLimits = {
  heapBytes: 32 * 1024 * 1024, wasmBytes: 48 * 1024 * 1024, stackBytes: 192 * 1024, cpuMs: 250, wallMs: 15_000, resultBytes: 256 * 1024,
  responseBytes: 2 * 1024 * 1024, requestMs: 10_000, inFlight: 4, burst: 300, perMinute: 600,
}

// Addresses a public host may never resolve to.
const forbidden = new BlockList()
for (const [net, prefix] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4]]) forbidden.addSubnet(net, prefix, 'ipv4')
for (const [net, prefix] of [['::', 128], ['::1', 128], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8], ['::ffff:0:0', 96], ['64:ff9b::', 96]]) forbidden.addSubnet(net, prefix, 'ipv6')
const isForbidden = address => forbidden.check(address, isIP(address) === 6 ? 'ipv6' : 'ipv4')

class Refused extends Error {}

/**
 * The broker for one extension.
 *   manifest.runtime: { network: [{host}], local: [{setting, protocols}], settings: [{key, secret, sendTo}] }
 *   values: the Owner's setting values (secrets included). trusted: { [origin]: sha256 fingerprint }.
 *   overrides (tests only): { [host]: address } to point a declared public host at a fixture server.
 */
export function broker({ manifest, values, trusted = {}, overrides = {}, nonce, limits }) {
  const runtime = manifest.runtime
  const publicHosts = new Set(runtime.network.map(entry => entry.host))
  const localOrigins = new Map() // origin -> setting key
  for (const device of runtime.local ?? []) {
    const value = values[device.setting]
    if (!value) continue
    const url = new URL(value)
    if (!device.protocols.includes(url.protocol.slice(0, -1))) continue
    localOrigins.set(url.origin, device.setting)
  }
  const secrets = new Map(runtime.settings.filter(s => s.secret).map(s => [s.key, { value: values[s.key], sendTo: new Set(s.sendTo) }]))
  const marker = new RegExp(`\\u2063haku-secret:${nonce}:([a-z][a-zA-Z0-9]{0,31})\\u2063`, 'g')
  const anyMarker = /⁣haku-secret:/
  const jar = new Map() // origin -> Map(name -> value)
  let inFlight = 0
  let tokens = limits.burst
  let refilled = Date.now()
  const stats = { requests: 0, refused: 0, bytesIn: 0 }

  /** Puts secret values in place of handles, refusing any handle this destination may not receive. */
  function substitute(text, destination, inUrl = false) {
    if (text == null) return text
    if (inUrl && /%E2%81%A3haku-secret/i.test(text)) throw new Refused('Malformed secret handle')
    const out = text.replace(marker, (_, key) => {
      const secret = secrets.get(key)
      if (!secret || secret.value == null) throw new Refused(`No secret setting "${key}"`)
      if (!secret.sendTo.has(destination)) throw new Refused(`The "${key}" setting can't be sent to ${destination}`)
      return inUrl ? encodeURIComponent(secret.value) : secret.value
    })
    if (anyMarker.test(out)) throw new Refused('Malformed secret handle')
    return out
  }

  async function resolveAddress(url) {
    if (localOrigins.has(url.origin)) return { address: url.hostname.replace(/^\[|\]$/g, ''), destination: `local:${localOrigins.get(url.origin)}`, local: true }
    if (url.protocol !== 'https:') throw new Refused(`Only https is allowed to public hosts: ${url.origin}`)
    if (url.port && url.port !== '443') throw new Refused(`Port ${url.port} is not allowed: ${url.host}`)
    if (isIP(url.hostname.replace(/^\[|\]$/g, ''))) throw new Refused(`IP addresses are not allowed: ${url.hostname}`)
    if (!publicHosts.has(url.hostname)) throw new Refused(`Not a declared host: ${url.hostname}`)
    if (overrides[url.hostname]?.fixture) return { address: overrides[url.hostname].fixture, port: overrides[url.hostname].port, destination: url.hostname, local: false, fixture: true }
    const addresses = overrides[url.hostname]?.resolve ?? (await lookup(url.hostname, { all: true })).map(entry => entry.address)
    if (!addresses.length || addresses.some(isForbidden)) throw new Refused(`${url.hostname} resolves to a private or reserved address`)
    return { address: addresses[0], destination: url.hostname, local: false }
  }

  function take() {
    const now = Date.now()
    tokens = Math.min(limits.burst, tokens + ((now - refilled) / 60_000) * limits.perMinute)
    refilled = now
    if (tokens < 1) throw new Refused('Rate limit: too many requests')
    tokens -= 1
  }

  async function fetchFor(raw) {
    const request = JSON.parse(raw)
    stats.requests++
    let url
    try { url = new URL(request.url) } catch { throw new Refused('Not a URL') }
    if (!['http:', 'https:'].includes(url.protocol)) throw new Refused(`Protocol ${url.protocol} is not allowed`)
    if (url.username || url.password) throw new Refused('Credentials in URLs are not allowed')
    if (inFlight >= limits.inFlight) throw new Refused('Too many requests in flight')
    take()
    const target = await resolveAddress(url)
    // URL parsing percent-encodes the handle's separator, so decode it before substituting, then encode the value.
    const encodedHandle = new RegExp(`%E2%81%A3haku-secret(?::|%3A)${nonce}(?::|%3A)([a-z][a-zA-Z0-9]{0,31})%E2%81%A3`, 'gi')
    const path = substitute((url.pathname + url.search).replace(encodedHandle, (_, key) => `\u2063haku-secret:${nonce}:${key}\u2063`), target.destination, true)
    const headers = {}
    for (const [name, value] of Object.entries(request.headers ?? {})) {
      if (/^(host|cookie|connection|content-length|transfer-encoding)$/i.test(name)) continue
      headers[name] = substitute(String(value), target.destination)
    }
    const body = substitute(request.body, target.destination)
    const cookies = jar.get(url.origin)
    if (cookies?.size) headers.cookie = [...cookies].map(([k, v]) => `${k}=${v}`).join('; ')
    inFlight++
    try {
      return await send(url, target, { method: request.method, path, headers, body })
    } finally { inFlight-- }
  }

  function send(url, target, { method, path, headers, body }) {
    const isHttps = url.protocol === 'https:'
    const pin = trusted[url.origin]
    return new Promise((resolve, reject) => {
      const options = {
        host: target.address, port: target.port ?? (url.port || (isHttps ? 443 : 80)), method, path,
        headers: { ...headers, host: url.host }, servername: isIP(url.hostname) ? undefined : url.hostname,
        timeout: limits.requestMs, agent: false,
      }
      if (isHttps && target.local) {
        // A home device: accept its certificate only if the Owner trusted this exact fingerprint.
        options.rejectUnauthorized = false
      }
      if (isHttps && target.fixture) options.rejectUnauthorized = false
      const req = (isHttps ? https : http).request(options, res => {
        if (isHttps && target.local) {
          const cert = res.socket.getPeerX509Certificate?.()
          const fingerprint = cert?.fingerprint256
          const verified = res.socket.authorized
          if (!verified && fingerprint !== pin) {
            res.destroy()
            reject(new Refused(`Untrusted certificate for ${url.origin}: ${fingerprint}`))
            return
          }
        }
        const chunks = []
        let size = 0
        res.on('data', chunk => {
          size += chunk.length
          if (size > limits.responseBytes) { res.destroy(); reject(new Refused(`Response over ${limits.responseBytes} bytes`)); return }
          chunks.push(chunk)
        })
        res.on('end', () => {
          stats.bytesIn += size
          for (const line of [res.headers['set-cookie'] ?? []].flat()) {
            const [pair] = line.split(';')
            const at = pair.indexOf('=')
            if (at > 0) {
              if (!jar.has(url.origin)) jar.set(url.origin, new Map())
              jar.get(url.origin).set(pair.slice(0, at).trim(), pair.slice(at + 1).trim())
            }
          }
          const responseHeaders = {}
          for (const [name, value] of Object.entries(res.headers)) if (name !== 'set-cookie') responseHeaders[name] = String(value)
          // Redirects are returned, never followed.
          resolve({ status: res.statusCode, headers: responseHeaders, body: Buffer.concat(chunks).toString('utf8') })
        })
      })
      req.on('timeout', () => req.destroy(new Refused(`No answer from ${url.host} within ${limits.requestMs} ms`)))
      req.on('error', error => reject(error instanceof Refused ? error : new Error(`${url.host}: ${error.code ?? error.message}`)))
      if (body != null) req.write(body)
      req.end()
    })
  }

  return {
    stats,
    async fetch(raw) {
      try { return JSON.stringify(await fetchFor(raw)) }
      catch (error) {
        if (error instanceof Refused) stats.refused++
        // Never echo a secret back into the sandbox.
        let message = error.message
        for (const { value } of secrets.values()) if (value) message = message.split(value).join('…')
        return JSON.stringify({ error: message })
      }
    },
  }
}

/** Starts a runner for one extension. */
export async function startRunner({ code, manifest, values = {}, trusted, overrides, limits = defaultLimits, household = null, onLog = () => {}, tap = () => {}, extraFlags = [] }) {
  const nonce = randomBytes(12).toString('hex')
  const net = broker({ manifest, values, trusted, overrides, nonce, limits })
  const store = new Map()
  const storeLimit = manifest.runtime.storageBytes ?? 1024 * 1024
  const spawnedAt = performance.now()
  const child = fork(`${here}/runner.mjs`, [], {
    execArgv: ['--permission', `--allow-fs-read=${here}`, '--max-old-space-size=64', '--disable-wasm-trap-handler', ...extraFlags],
    env: {}, stdio: ['ignore', 'inherit', 'inherit', 'ipc'], serialization: 'json',
  })
  const rawSend = child.send.bind(child)
  child.send = message => { tap(message); return rawSend(message) }
  const waiters = new Map()
  const pendingCalls = new Map()
  child.on('exit', (code, signal) => {
    for (const [id, resolve] of pendingCalls) resolve({ error: `Runner exited (${signal ?? code})`, cpuMs: 0 })
    pendingCalls.clear()
  })
  let nextCall = 1
  const once = type => new Promise(resolve => waiters.set(type, resolve))
  const settings = Object.fromEntries(manifest.runtime.settings.filter(s => !s.secret).map(s => [s.key, values[s.key] ?? null]))

  child.on('message', async message => {
    if (message.type === 'fetch') child.send({ type: 'reply', id: message.id, payload: await net.fetch(message.payload) })
    else if (message.type === 'store') {
      const op = JSON.parse(message.payload)
      let payload = ''
      if (op.op === 'get') payload = store.get(op.key) ?? ''
      else if (op.op === 'delete') store.delete(op.key)
      else if (op.op === 'set') {
        const used = [...store].reduce((sum, [k, v]) => sum + (k === op.key ? 0 : k.length + v.length), 0)
        if (used + op.key.length + op.value.length > storeLimit) payload = JSON.stringify({ error: 'Storage quota exceeded' })
        else store.set(op.key, op.value)
      }
      child.send({ type: 'reply', id: message.id, payload })
    } else if (message.type === 'log') onLog(message.level, message.message)
    else if (message.type === 'result') { pendingCalls.get(message.id)?.(message); pendingCalls.delete(message.id) }
    else if (message.type === 'fatal' && pendingCalls.size) {
      // The runner failed outside the sandbox's own error handling: fail every open call.
      for (const [id, resolve] of pendingCalls) resolve({ error: `Runner error: ${message.message}`, cpuMs: 0 })
      pendingCalls.clear()
    }
    else { waiters.get(message.type)?.(message); waiters.delete(message.type) }
  })
  await once('started')
  child.send({ type: 'load', code, limits, nonce })
  const loaded = await Promise.race([once('loaded'), once('fatal')])
  if (loaded.type === 'fatal') { child.kill(); throw new Error(loaded.message) }
  const startupMs = performance.now() - spawnedAt

  return {
    startupMs, loaded, broker: net, store, pid: child.pid,
    async call(handler, ...args) {
      const id = `c${nextCall++}`
      const done = new Promise(resolve => pendingCalls.set(id, resolve))
      child.send({ type: 'call', id, handler, args, data: { settings, household } })
      return done
    },
    async memory() { const reply = once('memory'); child.send({ type: 'memory' }); return reply },
    async probe() { const reply = once('probe'); child.send({ type: 'probe' }); return (await reply).results },
    stop() { child.kill() },
  }
}

export function fingerprint(pem) { return new X509Certificate(pem).fingerprint256 }

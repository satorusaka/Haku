// The Haku server as `haku dev --server` talks to it: HTTPS with the certificates this computer trusts, and a token
// kept in the author's own settings folder.
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { Agent, request } from 'node:https'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { getCACertificates } from 'node:tls'
import type { ZodType } from 'zod'
import { ExtensionProblem } from '../release-files.ts'

/** The server refused a request, with its code and, for a build, what is wrong with it. */
export class ServerRefusal extends Error {
  readonly status: number
  readonly code: string
  readonly issues: { path: string; message: string }[]
  readonly needsHaku?: string
  constructor(status: number, body: { code?: unknown; issues?: { path: string; message: string }[]; needsHaku?: string }) {
    super(typeof body.code === 'string' ? body.code : `HTTP ${status}`)
    this.status = status
    this.code = typeof body.code === 'string' ? body.code : ''
    this.issues = Array.isArray(body.issues) ? body.issues : []
    this.needsHaku = body.needsHaku
  }
}

/** The address of the server as the browser shows it, without a path. */
export function serverAddress(text: string) {
  const url = URL.parse(text.includes('://') ? text : 'https://' + text)
  if (!url || url.protocol !== 'https:' || url.username || url.password) throw new ExtensionProblem([`--server is your Haku's address, such as https://haku.local.`])
  return url.origin
}

const untrusted = new Set(['DEPTH_ZERO_SELF_SIGNED_CERT', 'SELF_SIGNED_CERT_IN_CHAIN', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'UNABLE_TO_GET_ISSUER_CERT', 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY'])
/** A certificate problem doesn't go away by trying again. */
export function certificateProblem(error: unknown, server: string) {
  const code = (error as NodeJS.ErrnoException | undefined)?.code ?? ''
  if (untrusted.has(code)) return new ExtensionProblem([`This computer doesn't trust the certificate of ${server}. Trust it in the system's settings, or name its file in NODE_EXTRA_CA_CERTS.`])
  if (code === 'CERT_HAS_EXPIRED') return new ExtensionProblem([`The certificate of ${server} has expired.`])
  if (code === 'ERR_TLS_CERT_ALTNAME_INVALID') return new ExtensionProblem([`The certificate of ${server} is for another address.`])
  return undefined
}

export function connectTo(server: string) {
  // Node trusts its own list. The browser that opens Studio trusts the system's, where a home server's certificate is.
  const agent = new Agent({ keepAlive: true, ca: [...new Set([...getCACertificates('default'), ...getCACertificates('system')])] })
  function send(method: 'GET' | 'POST', path: string, { token, body, file }: { token?: string; body?: unknown; file?: Uint8Array } = {}) {
    const payload = file ?? (body === undefined ? undefined : Buffer.from(JSON.stringify(body)))
    return new Promise<unknown>((resolve, reject) => {
      const sent = request(server + '/api/v1/extensions/computers' + path, {
        agent, method, timeout: 15_000,
        headers: {
          origin: server, accept: 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}),
          ...(payload ? { 'content-type': file ? 'application/octet-stream' : 'application/json', 'content-length': payload.byteLength } : {}),
        },
      }, response => {
        const chunks: Buffer[] = []
        response.on('data', chunk => chunks.push(chunk as Buffer))
        response.on('error', reject)
        response.on('end', () => {
          const text = Buffer.concat(chunks).toString()
          let answer: unknown
          try { answer = text ? JSON.parse(text) : undefined } catch { /* not Haku, or a proxy's own page */ }
          const status = response.statusCode ?? 0
          if (status >= 200 && status < 300) resolve(answer)
          else reject(new ServerRefusal(status, answer && typeof answer === 'object' ? answer : {}))
        })
      })
      sent.on('timeout', () => sent.destroy(new Error('No answer within 15 seconds.')))
      sent.on('error', reject)
      sent.end(payload)
    })
  }
  return {
    async call<T>(schema: ZodType<T>, ...args: Parameters<typeof send>) {
      const answer = schema.safeParse(await send(...args))
      if (!answer.success) throw new ExtensionProblem([`${server} didn't answer like a Haku this haku-sdk works with.`])
      return answer.data
    },
    async tell(...args: Parameters<typeof send>) { await send(...args) },
    close: () => agent.destroy(),
  }
}
export type ServerConnection = ReturnType<typeof connectTo>

/** Outside the project, so a token is never committed: one for each server and extension. */
export function tokenStore(folder = process.env.HAKU_CONFIG_DIR ?? join(
  process.platform === 'win32' && process.env.APPDATA ? process.env.APPDATA : process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config'), 'haku')) {
  const path = join(folder, 'computers.json')
  function read(): Record<string, string> {
    if (!existsSync(path)) return {}
    try {
      const stored = JSON.parse(readFileSync(path, 'utf8')) as unknown
      return stored && typeof stored === 'object' && !Array.isArray(stored) ? stored as Record<string, string> : {}
    } catch { return {} }
  }
  const key = (server: string, extension: string) => `${server} ${extension}`
  return {
    get(server: string, extension: string) {
      const token = read()[key(server, extension)]
      return typeof token === 'string' ? token : undefined
    },
    set(server: string, extension: string, token: string | undefined) {
      const { [key(server, extension)]: _old, ...others } = read()
      mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
      const next = `${path}.${process.pid}`
      writeFileSync(next, JSON.stringify(token ? { ...others, [key(server, extension)]: token } : others, null, 2) + '\n', { mode: 0o600 })
      chmodSync(next, 0o600)
      renameSync(next, path)
    },
  }
}

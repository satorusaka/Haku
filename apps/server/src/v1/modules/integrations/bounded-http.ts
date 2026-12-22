import { request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { EndpointError, resolveHttpDestination } from './endpoint-policy.ts'
import type { SocketOptions } from './endpoint-policy.ts'

export class HttpReadError extends Error {
  readonly code: 'unreachable' | 'incompatible' | 'restrictedEndpoint' | 'httpStatus'
  readonly status?: number
  /** When a rate-limited answer (403 or 429 with no requests left, or Retry-After) says to try again, in epoch ms. */
  readonly retryAt?: number

  constructor(code: HttpReadError['code'], status?: number, retryAt?: number) {
    super('The HTTP response could not be used.')
    this.code = code
    this.status = status
    this.retryAt = retryAt
  }
}

type Headers = Record<string, string | string[] | undefined>

/** A 403 or 429 that says when to try again: Retry-After, or an exhausted x-ratelimit-remaining with its reset. */
export function rateLimitRetryAt(status: number, headers: Headers, now = Date.now()): number | undefined {
  if (status !== 403 && status !== 429) return undefined
  const retryAfter = Number(headers['retry-after'])
  if (headers['retry-after'] !== undefined && Number.isFinite(retryAfter) && retryAfter >= 0) return now + retryAfter * 1000
  const reset = Number(headers['x-ratelimit-reset'])
  if (headers['x-ratelimit-remaining'] === '0' && Number.isFinite(reset) && reset > 0) return Math.max(now, reset * 1000)
  return undefined
}

function statusError(status: number, headers: Headers) {
  return new HttpReadError('httpStatus', status, rateLimitRetryAt(status, headers))
}

/**
 * Reads a picture of at most `limit` bytes from a URL whose lookup was already checked and pinned. The content type isn't
 * checked: Home Assistant can send a cover without one (HAK-537), so the caller must decode the bytes before using them.
 */
export function readHttpImage(url: URL, options: {
  limit: number
  lookup: NonNullable<Parameters<typeof httpRequest>[1]>['lookup']
  headers?: Record<string, string>
  signal: AbortSignal
}): Promise<Buffer> {
  const signal = AbortSignal.any([options.signal, AbortSignal.timeout(5000)])
  if (signal.aborted) return Promise.reject(new HttpReadError('unreachable'))
  const send = url.protocol === 'https:' ? httpsRequest : httpRequest
  return new Promise((resolve, reject) => {
    const req = send(url, {
      method: 'GET', agent: false, lookup: options.lookup, signal, headers: { Accept: 'image/*', ...options.headers },
    }, response => {
      const status = response.statusCode ?? 0
      if (status !== 200) {
        response.destroy()
        reject(new HttpReadError('httpStatus', status))
        return
      }
      if ((response.headers['content-encoding'] && response.headers['content-encoding'] !== 'identity')
        || Number(response.headers['content-length']) > options.limit) {
        response.destroy()
        reject(new HttpReadError('incompatible'))
        return
      }
      const chunks: Buffer[] = []
      let bytes = 0
      response.on('error', () => reject(new HttpReadError('unreachable')))
      response.on('data', (chunk: Buffer) => {
        bytes += chunk.length
        if (bytes > options.limit) {
          reject(new HttpReadError('incompatible'))
          response.destroy()
        } else chunks.push(chunk)
      })
      response.on('end', () => resolve(Buffer.concat(chunks)))
    })
    req.on('error', () => reject(new HttpReadError('unreachable')))
    req.end()
  })
}

export async function readHttpJson(url: URL, options: {
  limit: number
  privateEndpoint?: boolean
  headers?: Record<string, string>
  signal: AbortSignal
  socketOptions?: SocketOptions
}): Promise<unknown> {
  let lookup
  try {
    lookup = await resolveHttpDestination(url, options.privateEndpoint ?? false, options.socketOptions)
  } catch (error) {
    if (error instanceof EndpointError && error.reason !== 'unreachable') throw new HttpReadError('restrictedEndpoint')
    throw new HttpReadError('unreachable')
  }
  const signal = AbortSignal.any([options.signal, AbortSignal.timeout(5000)])
  if (signal.aborted) throw new HttpReadError('unreachable')
  const send = url.protocol === 'https:' ? httpsRequest : httpRequest
  return new Promise((resolve, reject) => {
    const req = send(url, { method: 'GET', agent: false, lookup, signal, headers: { Accept: 'application/json', ...options.headers } }, response => {
      const status = response.statusCode ?? 0
      if (status !== 200) {
        response.destroy()
        reject(statusError(status, response.headers))
        return
      }
      if (!/^application\/(?:json|[a-z0-9.+-]+\+json)(?:\s*;|$)/i.test(response.headers['content-type'] ?? '')
        || (response.headers['content-encoding'] && response.headers['content-encoding'] !== 'identity')
        || Number(response.headers['content-length']) > options.limit) {
        response.destroy()
        reject(new HttpReadError('incompatible'))
        return
      }
      const chunks: Buffer[] = []
      let bytes = 0
      response.on('error', () => reject(new HttpReadError('unreachable')))
      response.on('data', (chunk: Buffer) => {
        bytes += chunk.length
        if (bytes > options.limit) {
          reject(new HttpReadError('incompatible'))
          response.destroy()
        } else chunks.push(chunk)
      })
      response.on('end', () => {
        try { resolve(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)))) }
        catch { reject(new HttpReadError('incompatible')) }
      })
    })
    req.on('error', () => reject(new HttpReadError('unreachable')))
    req.end()
  })
}

/**
 * Reads at most `limit` bytes of any content type from a public URL, such as a file on raw.githubusercontent.com. A
 * response that isn't 200 rejects with its status, and with when to try again if it was rate-limited.
 */
export async function readHttpBytes(url: URL, options: { limit: number; headers?: Record<string, string>; signal: AbortSignal }): Promise<Buffer> {
  let lookup
  try {
    lookup = await resolveHttpDestination(url, false)
  } catch (error) {
    if (error instanceof EndpointError && error.reason !== 'unreachable') throw new HttpReadError('restrictedEndpoint')
    throw new HttpReadError('unreachable')
  }
  const signal = AbortSignal.any([options.signal, AbortSignal.timeout(5000)])
  if (signal.aborted) throw new HttpReadError('unreachable')
  return new Promise((resolve, reject) => {
    const req = httpsRequest(url, { method: 'GET', agent: false, lookup, signal, headers: options.headers }, response => {
      const status = response.statusCode ?? 0
      if (status !== 200) {
        response.destroy()
        reject(statusError(status, response.headers))
        return
      }
      if ((response.headers['content-encoding'] && response.headers['content-encoding'] !== 'identity')
        || Number(response.headers['content-length']) > options.limit) {
        response.destroy()
        reject(new HttpReadError('incompatible'))
        return
      }
      const chunks: Buffer[] = []
      let bytes = 0
      response.on('error', () => reject(new HttpReadError('unreachable')))
      response.on('data', (chunk: Buffer) => {
        bytes += chunk.length
        if (bytes > options.limit) {
          reject(new HttpReadError('incompatible'))
          response.destroy()
        } else chunks.push(chunk)
      })
      response.on('end', () => resolve(Buffer.concat(chunks)))
    })
    req.on('error', () => reject(new HttpReadError('unreachable')))
    req.end()
  })
}

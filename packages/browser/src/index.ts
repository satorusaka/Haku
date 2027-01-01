import { v1HttpProblemSchema } from '@haku/contracts'
import type { FieldIssue } from '@haku/contracts'

type Problem = {
  code: string
  message: string
  issues?: FieldIssue[]
  activeRevisionId?: string | null
  currentRevisionId?: string | null
  requestId?: string
  affectedDisplayIds?: string[]
  affectedRuleIds?: string[]
  artifact?: { path: string; expectedSha256: string; receivedSha256: string }
  /** With INCOMPATIBLE_EXTENSION: the oldest Haku the release works on, when it says (HAK-604). */
  needsHaku?: string
  /** With EXTENSION_BLOCKED: why the community catalog blocked the release. */
  reason?: string
  testResult?: 'unreachable' | 'invalidCredentials' | 'incompatible' | 'restrictedEndpoint'
  /** An extension module's own words for why its connection test failed (HAK-363). */
  testMessage?: string
  /** With SETTING_SEARCH_FAILED: the field of the form the extension says is wrong (HAK-842). */
  field?: string
  /** With GITHUB_RATE_LIMITED: when GitHub takes this server's requests again (HAK-374). */
  retryAt?: string
  /** With GITHUB_RATE_LIMITED: whether a connected GitHub account's token was used (HAK-375). */
  githubConnected?: boolean
}
export type RequestOptions = {
  method?: string; body?: unknown; signal?: AbortSignal; /** Sent as is, such as an uploaded image. */ file?: Blob
  headers?: Record<string, string>
}

/** A random UUID. Browsers leave their own out over plain HTTP, where Haku also runs (ADR-043). */
export function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = bytes[6]! & 0x0f | 0x40
  bytes[8] = bytes[8]! & 0x3f | 0x80
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('').replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-')
}

export class RequestError extends Error {
  status: number
  problem: Problem
  constructor(status: number, problem: Problem) {
    super(problem.message)
    this.status = status
    this.problem = problem
  }
}

/**
 * The widget format this client renders (ADR-042, HAK-322). Once set, every request declares it, and a server of
 * another format answers 409 CLIENT_UPDATE_REQUIRED before any widget data. Format 2 clients never set it.
 */
let widgetFormat: 1 | undefined
export const declareWidgetFormat = (format: 1) => { widgetFormat = format }
export const declaredWidgetFormat = () => widgetFormat

async function request(path: string, options: RequestOptions) {
  const { method = 'GET', body, signal, file, headers } = options
  const format: Record<string, string> = { ...headers, ...widgetFormat ? { 'X-Haku-Widget-Format': String(widgetFormat) } : {} }
  const response = await fetch('/api/v1' + path, {
    method, signal, cache: 'no-store', credentials: 'same-origin',
    ...(file ? { headers: { ...format, 'Content-Type': file.type }, body: file }
      : body === undefined ? { headers: format } : { headers: { ...format, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  })
  if (!response.ok) {
    const failed: unknown = await response.json().catch(() => undefined)
    const contentType = response.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase()
    if (contentType === 'application/problem+json') {
      const parsed = v1HttpProblemSchema.safeParse(failed)
      if (parsed.success && parsed.data.status === response.status) {
        const { title, detail, code, issues, currentRevisionId, requestId, affectedDisplayIds, affectedRuleIds, artifact, needsHaku, reason, testResult, testMessage, field, retryAt, githubConnected } = parsed.data
        throw new RequestError(response.status, {
          code, message: detail ?? title, issues, currentRevisionId, requestId, affectedDisplayIds, affectedRuleIds, artifact, needsHaku, reason, testResult, testMessage, field, retryAt, githubConnected,
        })
      }
    } else if (failed && typeof failed === 'object' && 'error' in failed) {
      const legacy = failed.error as Problem | undefined
      if (typeof legacy?.code === 'string' && typeof legacy.message === 'string') throw new RequestError(response.status, legacy)
    }
    throw new RequestError(response.status, {
      code: 'REQUEST_FAILED', message: 'Haku could not complete the request.', requestId: response.headers.get('x-request-id') ?? undefined,
    })
  }
  return response
}

export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const response = await request(path, options)
  return response.status === 204 ? undefined as T : response.json()
}

export async function apiNoContent(path: string, options: RequestOptions): Promise<void> {
  await request(path, options)
}

export async function apiV1<T>(path: string, schema: { parse(value: unknown): T }, options: RequestOptions = {}): Promise<T> {
  const response = await request(path, options)
  try {
    return schema.parse(await response.json())
  } catch (error) {
    if (options.signal?.aborted) throw error
    throw new RequestError(426, {
      code: 'INCOMPATIBLE_SERVER', message: 'Reload this page to update the Haku client.',
      requestId: response.headers.get('x-request-id') ?? undefined,
    })
  }
}

export const errorMessage = (error: unknown) => error instanceof RequestError ? error.message : 'Cannot reach Haku. Check the connection and try again.'

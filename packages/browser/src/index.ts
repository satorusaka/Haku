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
  testResult?: 'unreachable' | 'invalidCredentials' | 'incompatible' | 'restrictedEndpoint'
}
export type RequestOptions = { method?: string; body?: unknown; signal?: AbortSignal; /** Sent as is, such as an uploaded image. */ file?: Blob }

export class RequestError extends Error {
  status: number
  problem: Problem
  constructor(status: number, problem: Problem) {
    super(problem.message)
    this.status = status
    this.problem = problem
  }
}

async function request(path: string, options: RequestOptions) {
  const { method = 'GET', body, signal, file } = options
  const response = await fetch('/api/v1' + path, {
    method, signal, cache: 'no-store', credentials: 'same-origin',
    ...(file ? { headers: { 'Content-Type': file.type }, body: file }
      : body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  })
  if (!response.ok) {
    const failed: unknown = await response.json().catch(() => undefined)
    const contentType = response.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase()
    if (contentType === 'application/problem+json') {
      const parsed = v1HttpProblemSchema.safeParse(failed)
      if (parsed.success && parsed.data.status === response.status) {
        const { title, detail, code, issues, currentRevisionId, requestId, affectedDisplayIds, affectedRuleIds, artifact, testResult } = parsed.data
        throw new RequestError(response.status, {
          code, message: detail ?? title, issues, currentRevisionId, requestId, affectedDisplayIds, affectedRuleIds, artifact, testResult,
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

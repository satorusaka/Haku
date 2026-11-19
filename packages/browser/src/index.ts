import type { FieldIssue } from '@haku/contracts'

type Problem = { code: string; message: string; issues?: FieldIssue[]; activeRevisionId?: string | null }

export class RequestError extends Error {
  status: number
  problem: Problem
  constructor(status: number, problem: Problem) {
    super(problem.message)
    this.status = status
    this.problem = problem
  }
}

export async function api<T>(path: string, options: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const { method = 'GET', body, signal } = options
  const response = await fetch('/api/v1' + path, {
    method, signal, cache: 'no-store', credentials: 'same-origin',
    ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  })
  if (!response.ok) {
    const failed = await response.json().catch(() => undefined) as { error?: Problem } | undefined
    throw new RequestError(response.status, failed?.error ?? { code: 'REQUEST_FAILED', message: 'Haku could not complete the request.' })
  }
  return response.status === 204 ? undefined as T : response.json()
}

export const errorMessage = (error: unknown) => error instanceof RequestError ? error.message : 'Cannot reach Haku. Check the connection and try again.'

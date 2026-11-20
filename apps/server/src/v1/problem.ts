import type { FieldIssue } from '@haku/contracts'

export type ProblemDetails = { currentRevisionId?: string | null, issues?: FieldIssue[], affectedDisplayIds?: string[], affectedRuleIds?: string[] }

export class V1Problem extends Error {
  readonly status: number
  readonly code: string
  readonly title: string
  readonly retryAfter?: number
  readonly details?: ProblemDetails

  constructor(status: number, code: string, title: string, retryAfter?: number, details?: ProblemDetails) {
    super(title)
    this.status = status
    this.code = code
    this.title = title
    this.retryAfter = retryAfter
    this.details = details
  }
}

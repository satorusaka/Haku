export class V1Problem extends Error {
  readonly status: number
  readonly code: string
  readonly title: string
  readonly retryAfter?: number

  constructor(status: number, code: string, title: string, retryAfter?: number) {
    super(title)
    this.status = status
    this.code = code
    this.title = title
    this.retryAfter = retryAfter
  }
}

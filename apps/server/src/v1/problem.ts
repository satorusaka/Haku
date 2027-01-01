import type { FieldIssue } from '@haku/contracts'

export type ProblemDetails = {
  currentRevisionId?: string | null, issues?: FieldIssue[], affectedDisplayIds?: string[], affectedRuleIds?: string[]
  artifact?: { path: string, expectedSha256: string, receivedSha256: string }
  /** With INCOMPATIBLE_EXTENSION: the oldest Haku the release works on, when it says (HAK-604). */
  needsHaku?: string
  /** With EXTENSION_BLOCKED: why the community catalog blocked the release (HAK-764). */
  reason?: string
  /** With INTEGRATION_TEST_FAILED or CONNECTOR_TEST_FAILED: why the connection couldn't be verified. */
  testResult?: 'unreachable' | 'invalidCredentials' | 'incompatible' | 'restrictedEndpoint'
  /** With INTEGRATION_TEST_FAILED or SETTING_SEARCH_FAILED: an extension module's own words for why it stopped or couldn't search (HAK-363, doc 12). */
  testMessage?: string
  /** With SETTING_SEARCH_FAILED: the field of the form the extension says is wrong (HAK-842). */
  field?: string
  /** With OAUTH_EXCHANGE_FAILED from a device sign-in: the provider's own error code, such as invalid_client (HAK-510). */
  providerError?: string
  /** With CLIENT_UPDATE_REQUIRED: the widget format this server runs. */
  widgetFormat?: 1
  /** With GITHUB_RATE_LIMITED: when GitHub takes requests from this server again (HAK-374). */
  retryAt?: string
  /** With GITHUB_RATE_LIMITED: whether a connected GitHub account's token was used (HAK-375). */
  githubConnected?: boolean
}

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

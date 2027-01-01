/** Limits the server enforces on a runtime module (ADR-041). Values from the HAK-87 spike. */
export type RunnerLimits = {
  /** QuickJS heap limit. Kept below `wasmBytes`, which is the hard cap. */
  heapBytes: number
  /** The WebAssembly memory the engine may address. The spike showed this, not the heap limit, stops a memory bomb. */
  wasmBytes: number
  stackBytes: number
  /** CPU time for loading the module, for handlers that shape long lists, for one page of `resolve`, and for the rest. */
  loadCpuMs: number
  catalogCpuMs: number
  resolveCpuMs: number
  callCpuMs: number
  /** Wall-clock time for one call, including waits on the network. */
  wallMs: number
  resultBytes: number
  responseBytes: number
  /** The largest picture of a report Haku fetches: a news site may only have the full-size one (HAK-614). */
  pictureBytes: number
  /** The largest photo Haku fetches for a photo source, and how many it fetches at once (HAK-542). */
  photoBytes: number
  photosInFlight: number
  /** The largest calendar file Haku reads for a module (HAK-551). */
  calendarBytes: number
  requestMs: number
  /** Requests, and exchanges, at once. The rest wait for their turn. */
  inFlight: number
  burst: number
  perMinute: number
}

export const defaultRunnerLimits: RunnerLimits = {
  heapBytes: 32 * 1024 * 1024, wasmBytes: 48 * 1024 * 1024, stackBytes: 192 * 1024,
  loadCpuMs: 1000, catalogCpuMs: 2000, resolveCpuMs: 5000, callCpuMs: 250, wallMs: 15_000, resultBytes: 256 * 1024,
  responseBytes: 2 * 1024 * 1024, pictureBytes: 10 * 1024 * 1024, photoBytes: 25 * 1024 * 1024, photosInFlight: 4, calendarBytes: 10 * 1024 * 1024, requestMs: 10_000, inFlight: 4, burst: 300, perMinute: 600,
}

export type RunnerHandler = 'catalog' | 'refresh' | 'follow' | 'invoke' | 'message' | 'history' | 'calendar' | 'report' | 'options' | 'check' | 'identify' | 'browse' | 'search' | 'resolve'
  | 'signIn.start' | 'signIn.poll' | 'signIn.end'

/** Messages from the server to a runner. */
export type RunnerRequest =
  | { type: 'load'; code: string; limits: RunnerLimits; nonce: string }
  /** `now` is for tests: the time the module reads during the call and after it. */
  | { type: 'call'; id: string; handler: RunnerHandler; args: unknown[]; data: unknown; cpuMs: number; now?: number }
  | { type: 'reply'; id: number; payload: string }
  | { type: 'memory' }

/** Messages from a runner to the server. */
export type RunnerReply =
  | { type: 'started' }
  | { type: 'loaded' }
  /** `broken`: the engine itself failed, so the runner is of no more use. */
  | { type: 'fatal'; message: string; broken?: boolean }
  | { type: 'log'; level: 'debug' | 'info' | 'warn' | 'error'; message: string }
  | { type: 'fetch' | 'calendar' | 'tasks' | 'store' | 'connection' | 'event' | 'resources' | 'renew'; id: number; payload: string }
  /** `keyRejected` is the module's reason for refusing the Owner's API key, or empty when it gave none (HAK-540). `field` is the form's field its error is about (HAK-842). */
  | { type: 'result'; id: string; cpuMs: number; wallMs: number; value?: unknown; error?: string; keyRejected?: string; field?: string }
  | { type: 'memory'; rss: number; engineBytes: number; cpuPercent: number }

/** Resources in one `refresh` call, and connection events in one `message` call. Haku makes several calls for more. */
export const keysPerCall = 20
export const eventsPerCall = 50

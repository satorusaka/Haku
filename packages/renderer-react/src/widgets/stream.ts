import type { WidgetPolicy } from '@haku/contracts/widgets'
import type { WidgetIntent } from './model.ts'

const safeDefault: WidgetPolicy = { send: 'release', feedback: 'confirmed' }
export function resolvePolicy(requested: WidgetPolicy = safeDefault, allowed: WidgetPolicy[] = [safeDefault]) {
  const match = (policy: WidgetPolicy) => allowed.find(x => x.send === policy.send && x.feedback === policy.feedback)
  return match(requested) ?? match(safeDefault)
}

type Sleep = (run: () => void, ms: number) => () => void
const timeout: Sleep = (run, ms) => {
  const timer = setTimeout(run, ms)
  return () => clearTimeout(timer)
}

/** One outstanding invocation per stream. A rejection also cancels unsent requests.
 * The host owns the report and must never derive it from an acknowledgement.
 */
export class IntentStream {
  private busy = false
  private disposed = false
  private queued?: WidgetIntent
  private cancel?: () => void
  private nextTime = -Infinity
  private readonly send: (request: WidgetIntent) => Promise<void>
  private readonly onError: () => void
  private readonly interval: number
  private readonly now: () => number
  private readonly sleep: Sleep
  constructor(
    send: (request: WidgetIntent) => Promise<void>,
    onError: () => void,
    interval: number,
    now = () => performance.now(),
    sleep = timeout,
  ) {
    this.send = send
    this.onError = onError
    this.interval = interval
    this.now = now
    this.sleep = sleep
  }
  queue(request: WidgetIntent) {
    if (this.disposed) return
    this.queued = request
    this.flush()
  }
  cancelQueued() {
    this.cancel?.()
    this.cancel = undefined
    this.queued = undefined
  }
  dispose() {
    this.cancelQueued()
    this.disposed = true
  }
  private flush() {
    if (this.disposed || this.busy || this.cancel || !this.queued) return
    const wait = this.nextTime - this.now()
    if (wait > 0) {
      this.cancel = this.sleep(() => {
        this.cancel = undefined
        this.flush()
      }, wait)
      return
    }
    const next = this.queued
    this.queued = undefined
    this.nextTime = this.now() + this.interval
    this.busy = true
    void this.invoke(next)
  }
  private async invoke(request: WidgetIntent) {
    try {
      await this.send(request)
    } catch {
      this.cancelQueued()
      if (!this.disposed) this.onError()
    } finally {
      this.busy = false
      this.flush()
    }
  }
}

/**
 * Whether a report confirms the value a control asked for. A number counts within one device step, since devices round
 * what they're sent (a Home Assistant fan keeps its percentage to its speed steps); anything else must match exactly.
 */
export function confirms(reported: unknown, target: unknown, step?: number) {
  if (reported === target) return true
  if (typeof reported !== 'number' || typeof target !== 'number' || !step || !(step > 0)) return false
  return Math.abs(reported - target) <= step + 1e-9
}

/** How long a control holds an asked-for value after the device took the command without reporting it, in ms. */
export const settleMs = 5000

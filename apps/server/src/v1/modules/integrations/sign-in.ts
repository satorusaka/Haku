import { createHash, randomBytes } from 'node:crypto'
import type { V1IntegrationDeviceSignIn } from '@haku/contracts'
import { V1Problem } from '../../problem.ts'

/**
 * The one sign-in coordinator (HAK-510). Every extension signs the Owner in through it: with OAuth on a
 * provider's page or on one at the Owner's own address, or with a short code on the provider's site. It keeps the sign-ins that
 * are waiting for the Owner, so there is one callback, one expiry and one limit, and the strategies only say how to
 * start and how to keep what comes back. API keys and tokens need none of this: they are secret settings, and
 * modules only ever hold handles to them.
 */

/** The one address providers send the Owner back to. The Owner registers it with an OAuth app. */
export const signInCallbackPath = '/api/v1/integrations/sign-in/callback'
export const signInRedirectUri = (origin: string) => new URL(signInCallbackPath, origin).href

/** What a redirect sign-in does when the Owner comes back. */
export type PendingSignIn =
  | { strategy: 'oauth'; integrationId: string; redirectUri: string }
  /** An extension that signs in at the address typed: a new connection there, or one that signs in again or moves. */
  | { strategy: 'address'; extensionId: string; endpoint: string; name?: string; integrationId?: string; allowDeviceControl: boolean; redirectUri: string }

/** What a device sign-in needs from its strategy: ask for a code, ask whether the Owner finished, keep the result. */
export type DeviceStrategy<T> = {
  start(): Promise<{ deviceCode: string; userCode: string; verificationUri: string; verificationUriComplete: string | null; expiresAt: number; intervalMs: number }>
  poll(deviceCode: string): Promise<T | 'pending' | 'slow-down'>
  keep(result: T): Promise<void>
  /** Called once, when the sign-in is over however it ended. */
  close?(): void
}

type Waiting = PendingSignIn & { ownerId: string; verifier: string; expiresAt: number }
type Device = Omit<V1IntegrationDeviceSignIn, 'expiresAt'> & { expiresAt: number; stop: AbortController }

export type SignInOptions = { now?: () => number; ttlMs?: number; limit?: number; devicePollMs?: number; signal?: AbortSignal }

/** A provider's own error code, such as invalid_client or access_denied, when it is safe to show and put in a URL. */
export const providerCode = (value: string | null | undefined) => value && /^[\w.-]{1,64}$/.test(value) ? value : undefined

export function createSignInCoordinator({ now = Date.now, ttlMs = 10 * 60_000, limit = 32, devicePollMs, signal }: SignInOptions = {}) {
  const waiting = new Map<string, Waiting>()
  const devices = new Map<string, Device>()

  function sweep() {
    const at = now()
    for (const [state, entry] of waiting) if (entry.expiresAt < at) waiting.delete(state)
  }

  /** Delays for a device poll, ended early when the server stops or the sign-in is replaced. */
  function pause(ms: number, stop: AbortSignal) {
    return new Promise<void>(resolve => {
      if (stop.aborted) return resolve()
      const timer = setTimeout(done, ms)
      timer.unref?.()
      stop.addEventListener('abort', done, { once: true })
      function done() { clearTimeout(timer); resolve() }
    })
  }

  return {
    /**
     * Starts a redirect sign-in: a single-use state and a PKCE challenge for the provider's page. The verifier stays
     * here until the Owner comes back to the callback.
     */
    begin(ownerId: string, pending: PendingSignIn) {
      sweep()
      if (waiting.size >= limit) throw new V1Problem(429, 'TOO_MANY_SIGN_INS', 'Too Many Requests')
      const state = randomBytes(32).toString('base64url')
      const verifier = randomBytes(48).toString('base64url')
      waiting.set(state, { ...pending, ownerId, verifier, expiresAt: now() + ttlMs })
      return { state, challenge: createHash('sha256').update(verifier).digest('base64url') }
    },
    /** The sign-in a callback finishes, once: only for the Owner who started it, and only before it expires. */
    take(state: string, ownerId: string) {
      const entry = waiting.get(state)
      if (!entry || entry.expiresAt < now() || entry.ownerId !== ownerId) throw new V1Problem(400, 'OAUTH_STATE_INVALID', 'Bad Request')
      waiting.delete(state)
      return entry
    },
    /**
     * Starts a device sign-in for a connection, replacing one already waiting, and polls in the background until the
     * Owner finishes, refuses or lets the code expire. Returns the code to show them.
     */
    async device<T>(integrationId: string, strategy: DeviceStrategy<T>): Promise<V1IntegrationDeviceSignIn> {
      const active = [...devices.values()].filter(entry => entry.status === 'waiting').length
      if (!devices.has(integrationId) && active >= limit) throw new V1Problem(429, 'TOO_MANY_SIGN_INS', 'Too Many Requests')
      devices.get(integrationId)?.stop.abort()
      let started
      try { started = await strategy.start() }
      catch (error) {
        strategy.close?.()
        throw error
      }
      const stop = new AbortController()
      const entry: Device = {
        userCode: started.userCode, verificationUri: started.verificationUri, verificationUriComplete: started.verificationUriComplete,
        expiresAt: started.expiresAt, status: 'waiting', problem: null, stop,
      }
      devices.set(integrationId, entry)
      const ended = () => stop.signal.aborted || signal?.aborted === true
      void (async () => {
        let interval = devicePollMs ?? started.intervalMs
        while (!ended()) {
          await pause(interval, signal ? AbortSignal.any([stop.signal, signal]) : stop.signal)
          if (ended()) return
          if (now() >= entry.expiresAt) { entry.status = 'expired'; return }
          try {
            const result = await strategy.poll(started.deviceCode)
            if (ended()) return
            if (result === 'pending') continue
            // RFC 8628: slow down adds five seconds to every later poll.
            if (result === 'slow-down') { interval += devicePollMs ?? 5000; continue }
            await strategy.keep(result)
            entry.status = 'signed-in'
            return
          } catch (error) {
            const code = providerCode((error as { oauthError?: string }).oauthError)
            entry.status = code === 'access_denied' ? 'denied' : code === 'expired_token' ? 'expired' : 'failed'
            entry.problem = code ?? null
            return
          }
        }
      })().finally(() => strategy.close?.())
      return present(entry)
    },
    /** The device sign-in waiting for this connection's Owner, or the last one's outcome. */
    deviceStatus(integrationId: string) {
      const entry = devices.get(integrationId)
      return entry ? present(entry) : null
    },
    /** Forgets a connection's device sign-in, ending its polling, as when it signs out or is removed. */
    forget(integrationId: string) {
      devices.get(integrationId)?.stop.abort()
      devices.delete(integrationId)
    },
  }
}

function present({ stop: _stop, expiresAt, ...entry }: Device): V1IntegrationDeviceSignIn {
  return { ...entry, expiresAt: new Date(expiresAt).toISOString() }
}

export type SignInCoordinator = ReturnType<typeof createSignInCoordinator>

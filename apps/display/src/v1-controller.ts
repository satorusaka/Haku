import { errorMessage, RequestError } from '@haku/browser'
import { displayV1 } from '@haku/browser/v1'
import { v1DisplaySettingsSubprotocol, v1DisplayStreamSchema, v1DisplaySubprotocol } from '@haku/contracts'
import type { V1Command, V1Navigation, V1RuntimeSnapshot } from '@haku/contracts'
import type { DisplayIntent, LightFeedback as PowerFeedback } from '@haku/renderer-react'
import { clearV1Display, identifyV1Display, loadV1Display, saveV1Display } from './v1Cache.ts'
import { v1Sync } from './v1Sync.ts'
import { actionKey, v1DisplayView } from './v1View.ts'
import type { V1DisplayView } from './v1View.ts'

/** How long a command runs before its control says Sending. */
const sendingAfterMs = 3000

// update: the server needs a newer display (R16). retired: the Owner retired this display (R17).
type Mode = 'starting' | 'pairing' | 'waiting' | 'live' | 'offline' | 'update' | 'retired'
type Session = Awaited<ReturnType<typeof displayV1.session>>
type Pending = { id: string; wait: number; deadline: number; action: string }
// Command outcome tags (display-runtime.md): FAILED is a danger, NO REPLY and MISMATCH warn, CANCELED keeps the last reported state.
type Outcome = { message: string; tone?: 'warning' | 'danger' }
const outcome: Record<Exclude<V1Command['status'], 'accepted' | 'dispatching'>, Outcome> = {
  confirmed: { message: '' }, different: { message: 'Mismatch', tone: 'warning' }, failed: { message: 'Failed', tone: 'danger' },
  unknown: { message: 'No reply', tone: 'warning' }, canceled: { message: 'Canceled' },
}

/** onSettings runs for each settings frame: the server's display settings or household schedule changed (ADR-030). */
export function createV1DisplayController(displayId: string, { onSettings }: { onSettings?: (versions: { version: number; householdVersion: number }) => void } = {}) {
  const listeners = new Set<() => void>()
  let queued = false
  let changed = true

  function cell<T>(initial: T) {
    let current = initial
    return {
      get value() { return current },
      set value(next: T) {
        if (Object.is(current, next)) return
        current = next
        changed = true
        if (!queued) {
          queued = true
          queueMicrotask(() => {
            queued = false
            listeners.forEach(listener => listener())
          })
        }
      },
    }
  }

  const mode = cell<Mode>('starting')
  const view = cell<V1DisplayView | undefined>(undefined)
  const pageId = cell<string | undefined>(undefined)
  const status = cell('Connecting to Haku…')
  const ready = cell(false)
  const cacheAvailable = cell(true)
  const pairError = cell('')
  const pairing = cell(false)
  const token = cell(new URLSearchParams(location.hash.slice(1)).get('pair'))
  const snapshot = cell<V1RuntimeSnapshot | undefined>(undefined)
  const feedback = cell(new Map<string, PowerFeedback>())
  const displayName = cell<string | undefined>(undefined)
  // True while the first snapshot of a paired display loads with nothing cached yet (R19).
  const firstLoad = cell(false)
  // True when Smart rotate chose the current page (R11); idle return leaves it alone.
  const ruleActive = cell(false)
  // What chose the page, for the R11 label; undefined when nothing did or the server didn't say.
  const rotationSignal = cell<V1Navigation['signal']>(undefined)
  const commands = new Map<string, Pending>()
  // The latest value a slider or stepper asked for while its previous command was in flight; it goes out next.
  const nextCommands = new Map<string, DisplayIntent>()
  let session: Session | undefined
  let saved: Awaited<ReturnType<typeof loadV1Display>>
  let socket: WebSocket | undefined
  let connection: AbortController | undefined
  let retry: number | undefined
  let watchdog: number | undefined
  let retryDelay = 600
  let stopped = true
  let lifecycle = 0
  let navigation: V1Navigation | undefined
  let navigationExpiry: number | undefined
  let manualRequest = 0
  let manualQueue = Promise.resolve()
  let suppressed: string | undefined
  let manualPending = false
  let wasLive = false

  function cacheError() { cacheAvailable.value = false }

  function show(next: V1DisplayView) {
    if (!next.pageIds.includes(pageId.value ?? '')) pageId.value = next.homePageId
    view.value = next
  }

  function feedbackFor(instanceId: string, entry?: PowerFeedback) {
    const next = new Map(feedback.value)
    if (entry) next.set(instanceId, entry)
    else next.delete(instanceId)
    feedback.value = next
  }

  function clearCommands() {
    for (const pending of commands.values()) {
      window.clearTimeout(pending.wait)
      window.clearTimeout(pending.deadline)
    }
    commands.clear()
    nextCommands.clear()
    feedback.value = new Map()
  }

  function clearNavigation(returnToPage: boolean) {
    window.clearTimeout(navigationExpiry)
    if (returnToPage && navigation && pageId.value === navigation.pageId) {
      pageId.value = navigation.returnPageId
    }
    navigation = undefined
    ruleActive.value = false
    rotationSignal.value = undefined
  }

  function applyNavigation(intent: V1Navigation | null) {
    if (!intent) { clearNavigation(true); return }
    if (manualPending || intent.navigationId === suppressed || intent.navigationId === navigation?.navigationId
      || intent.revisionId !== view.value?.revisionId) return
    const remaining = Date.parse(intent.expiresAt) - Date.now()
    if (remaining <= 0) return
    clearNavigation(false)
    navigation = intent
    ruleActive.value = true
    rotationSignal.value = intent.signal
    pageId.value = intent.pageId
    navigationExpiry = window.setTimeout(() => clearNavigation(true), remaining)
  }

  function navigate(next: string | undefined) {
    if (!next) return
    pageId.value = next
    if (navigation) suppressed = navigation.navigationId
    clearNavigation(false)
    const revisionId = view.value?.revisionId
    const active = connection
    if (!ready.value || !revisionId || !active) return
    const request = ++manualRequest
    manualPending = true
    manualQueue = manualQueue.then(async () => {
      if (request !== manualRequest || active.signal.aborted) return
      try {
        await displayV1.navigate({ revisionId, pageId: next }, AbortSignal.any([active.signal, AbortSignal.timeout(5000)]))
      } catch (error) {
        if (request !== manualRequest || !(error instanceof RequestError)) return
        if (error.status === 410) void ended(error)
        else if (error.problem.code === 'REVISION_CHANGED') reconnect()
      } finally {
        if (request === manualRequest) manualPending = false
      }
    })
  }

  function apply(nextSnapshot: V1RuntimeSnapshot | null, fresh = true) {
    if (!nextSnapshot) {
      view.value = undefined
      snapshot.value = undefined
      saved = undefined
      clearCommands()
      clearNavigation(false)
      mode.value = 'waiting'
      status.value = 'Waiting for a publication'
      if (session) void clearV1Display(session.pairingId, true).catch(cacheError)
    } else {
      const next = v1DisplayView(displayId, nextSnapshot)
      if (view.value?.revisionId !== nextSnapshot.revisionId) clearNavigation(false)
      snapshot.value = nextSnapshot
      show(next)
      // A state frame only carries widgets, so its navigation is whatever the last load had, usually from before Smart
      // rotate moved the display. Navigation frames and full loads keep it current; applying the stale one here would end
      // the rotation and jump back to the page it came from.
      if (fresh) applyNavigation(nextSnapshot.navigation)
      mode.value = 'live'
      status.value = 'Connected'
      firstLoad.value = false
      wasLive = true
      if (session) void saveV1Display(session, nextSnapshot).catch(cacheError)
    }
    ready.value = true
    retryDelay = 600
  }

  const sync = v1Sync({
    load: (revisionId, signal) => displayV1.snapshot(revisionId, AbortSignal.any([signal, AbortSignal.timeout(8000)])),
    apply(snapshot, fresh) { try { apply(snapshot, fresh) } catch { reconnect() } },
    loading() {
      ready.value = false
      if (!view.value) firstLoad.value = true
      clearCommands()
      status.value = 'Updating display…'
    },
    failed(error) {
      if (error instanceof RequestError && error.status === 426) incompatible(error)
      else reconnect()
    },
  })

  function stopConnection() {
    connection?.abort()
    connection = undefined
    sync.stop()
    ready.value = false
    clearCommands()
    clearNavigation(true)
    manualRequest++
    manualPending = false
    window.clearTimeout(retry)
    window.clearTimeout(watchdog)
    socket?.close()
    socket = undefined
  }

  function offline() {
    mode.value = 'offline'
    firstLoad.value = false
    // Without a network this browser is offline (R4); with one, Haku is unreachable and the display keeps trying (R8).
    status.value = navigator.onLine ? 'Reconnecting' : 'Offline'
  }

  function incompatible(error: RequestError) {
    stopConnection()
    offline()
    mode.value = 'update'
    status.value = error.message
  }

  /** The display was retired in Studio (R17): clear its saved pages and stop. */
  async function retire() {
    stopConnection()
    const pairingId = session?.pairingId ?? saved?.pairingId
    session = undefined
    saved = undefined
    view.value = undefined
    snapshot.value = undefined
    pageId.value = undefined
    firstLoad.value = false
    mode.value = 'retired'
    if (pairingId) await clearV1Display(pairingId).catch(cacheError)
  }

  /** A revocation signal or 410: ask the server whether the pairing ended or the display was retired. */
  async function ended(error?: RequestError) {
    if (error?.problem.code === 'DISPLAY_RETIRED') return retire()
    if (!error) {
      try { await displayV1.session(AbortSignal.timeout(5000)) } catch (cause) {
        if (cause instanceof RequestError && cause.problem.code === 'DISPLAY_RETIRED') return retire()
      }
    }
    return requirePairing(true)
  }

  function reconnect() {
    stopConnection()
    offline()
    retry = window.setTimeout(() => { void connect() }, retryDelay / 2 + Math.random() * retryDelay / 2)
    retryDelay = Math.min(15000, retryDelay * 2)
  }

  async function requirePairing(revoked: boolean) {
    stopConnection()
    const pairingId = session?.pairingId ?? saved?.pairingId
    session = undefined
    saved = undefined
    view.value = undefined
    snapshot.value = undefined
    suppressed = undefined
    pageId.value = undefined
    mode.value = 'pairing'
    if (revoked) pairError.value = 'This pairing has ended. Ask the owner for a fresh link.'
    if (pairingId) await clearV1Display(pairingId).catch(cacheError)
  }

  function dropFragment() {
    if (location.hash) history.replaceState(null, '', location.pathname + location.search)
    token.value = null
  }

  async function connect() {
    if (stopped) return
    stopConnection()
    const attempt = new AbortController()
    connection = attempt
    try {
      const current = await displayV1.session(AbortSignal.any([attempt.signal, AbortSignal.timeout(5000)]))
      if (attempt.signal.aborted || stopped) return
      if (current.displayId !== displayId) { void requirePairing(false); return }
      if ((session && session.pairingId !== current.pairingId) || (saved && saved.pairingId !== current.pairingId)) {
        saved = undefined
        view.value = undefined
        snapshot.value = undefined
        suppressed = undefined
        pageId.value = undefined
      }
      session = current
      if (current.displayName) displayName.value = current.displayName
      void identifyV1Display(current).catch(cacheError)
      dropFragment()
      mode.value = view.value ? 'offline' : 'starting'
      status.value = wasLive ? 'Reconnecting' : 'Connecting to Haku…'
      const url = new URL('/api/v1/runtime/stream', location.href)
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
      // Offer the settings frames first; a server without them picks the plain protocol.
      const active = new WebSocket(url, [v1DisplaySettingsSubprotocol, v1DisplaySubprotocol])
      socket = active
      let sequence = 0
      const watch = () => {
        window.clearTimeout(watchdog)
        watchdog = window.setTimeout(() => { if (!attempt.signal.aborted) reconnect() }, 45000)
      }
      watch()
      active.onclose = () => { if (!attempt.signal.aborted && !stopped) reconnect() }
      active.onerror = () => active.close()
      active.onmessage = event => {
        if (attempt.signal.aborted || stopped) return
        try {
          const frame = v1DisplayStreamSchema.parse(JSON.parse(event.data))
          if (frame.seq !== sequence + 1 || (sequence === 0 && frame.type !== 'sync' && frame.type !== 'revoked')) {
            active.close()
            return
          }
          sequence = frame.seq
          watch()
          if (frame.type === 'sync' || frame.type === 'state') sync.receive(frame)
          if (frame.type === 'revoked' && frame.pairingId === current.pairingId) void ended()
          if (frame.type === 'navigation') applyNavigation(frame)
          if (frame.type === 'settings') onSettings?.({ version: frame.version, householdVersion: frame.householdVersion })
          if (frame.type === 'command.result' && view.value?.revisionId === frame.revisionId) {
            for (const [instanceId, pending] of commands) {
              if (pending.id === frame.commandId) finish(instanceId, pending.id, outcome[frame.outcome])
            }
          }
        } catch { active.close() }
      }
    } catch (error) {
      if (attempt.signal.aborted || stopped) return
      if (error instanceof RequestError && error.status === 410) {
        void ended(error)
      } else if (error instanceof RequestError && error.status === 401) {
        void requirePairing(false)
      } else if (error instanceof RequestError && error.status === 426) {
        incompatible(error)
      } else reconnect()
    }
  }

  /** Pairs this browser; true once paired, so the display can go on to calibrate its screen (ADR-028). */
  async function redeem() {
    if (!token.value || pairing.value) return false
    pairing.value = true
    pairError.value = ''
    try {
      await displayV1.pair(displayId, token.value)
      dropFragment()
      await clearV1Display().catch(cacheError)
      saved = undefined
      view.value = undefined
      snapshot.value = undefined
      await connect()
      return true
    } catch (error) { pairError.value = errorMessage(error); return false }
    finally { pairing.value = false }
  }

  const asked = ({ inputKey, action, args }: DisplayIntent) => ({ inputKey, action, args })

  function finish(instanceId: string, id: string, result: Outcome) {
    const pending = commands.get(instanceId)
    if (pending?.id !== id) return
    window.clearTimeout(pending.wait)
    window.clearTimeout(pending.deadline)
    commands.delete(instanceId)
    feedbackFor(instanceId, result.message ? result : undefined)
    const next = nextCommands.get(instanceId)
    nextCommands.delete(instanceId)
    if (next) void command(next)
  }

  async function command(intent: DisplayIntent) {
    const { instanceId } = intent
    const current = view.value
    if (!ready.value || !current?.allowedActions.get(instanceId)?.has(actionKey(intent.inputKey, intent.action))) return
    const inFlight = commands.get(instanceId)
    if (inFlight) {
      // A level dragged or stepped further, a switch tapped again or another mode chosen while the last command is in
      // flight: keep the latest and send it next, so the final value always lands and nothing waits on Sending. The
      // widget shows the latest straight away. Button presses (no value) are dropped as before.
      const values = Object.values(intent.args)
      if (inFlight.action === actionKey(intent.inputKey, intent.action) && values.length && values.every(value => ['number', 'boolean', 'string'].includes(typeof value))) {
        nextCommands.set(instanceId, intent)
        const [only] = values
        const requested = values.length === 1 && typeof only === 'boolean' ? only : feedback.value.get(instanceId)?.requested
        feedbackFor(instanceId, { ...feedback.value.get(instanceId), requested, intent: asked(intent) })
      }
      return
    }
    const revisionId = current.revisionId
    const id = crypto.randomUUID()
    // A toggle shows its requested state while the command is in flight.
    const [only] = Object.values(intent.args)
    const requested = Object.keys(intent.args).length === 1 && typeof only === 'boolean' ? only : undefined
    // The widget shows what was asked for until the command settles (optimistic rendering).
    feedbackFor(instanceId, { requested, intent: asked(intent) })
    // Sending shows only for a command that takes a while: most land well inside 3 s, and the control already shows the value.
    const wait = window.setTimeout(() => {
      if (commands.get(instanceId)?.id === id) feedbackFor(instanceId, { ...feedback.value.get(instanceId), pending: true })
    }, sendingAfterMs)
    const deadline = window.setTimeout(async () => {
      const result = await displayV1.command(id, AbortSignal.timeout(2000)).catch(() => undefined)
      const status = result?.status
      finish(instanceId, id, status && status in outcome ? outcome[status as keyof typeof outcome] : outcome.unknown)
    }, 8000)
    commands.set(instanceId, { id, wait, deadline, action: actionKey(intent.inputKey, intent.action) })
    try {
      const accepted = await displayV1.sendCommand({ ...intent, commandId: id, revisionId }, AbortSignal.timeout(6000))
      if (accepted.status in outcome) finish(instanceId, id, outcome[accepted.status as keyof typeof outcome])
    } catch (error) {
      if (commands.get(instanceId)?.id !== id || !(error instanceof RequestError)) return
      if (error.status === 410) void ended(error)
      else if (error.problem.code === 'REVISION_CHANGED') reconnect()
      else if (error.status < 500) finish(instanceId, id, error.problem.code === 'CONTROL_NOT_ALLOWED' ? { message: 'Not allowed', tone: 'danger' } : { message: 'Rejected', tone: 'danger' })
    }
  }

  function whenOnline() { if (mode.value === 'offline') void connect() }
  async function start() {
    if (!stopped) return
    stopped = false
    const generation = ++lifecycle
    try {
      const cached = await loadV1Display(displayId)
      if (stopped || lifecycle !== generation) return
      saved = cached
      if (cached?.displayName) displayName.value = cached.displayName
      if (cached) {
        snapshot.value = cached.snapshot
        show(v1DisplayView(displayId, cached.snapshot))
      }
    } catch { cacheError() }
    if (stopped || lifecycle !== generation) return
    window.addEventListener('online', whenOnline)
    void connect()
  }

  function stop() {
    stopped = true
    lifecycle++
    stopConnection()
    window.removeEventListener('online', whenOnline)
  }

  function read() {
    return {
      mode: mode.value, view: view.value, snapshot: snapshot.value, pageId: pageId.value,
      status: status.value, ready: ready.value, cacheAvailable: cacheAvailable.value,
      pairError: pairError.value, pairing: pairing.value, token: token.value, feedback: feedback.value,
      displayName: displayName.value, firstLoad: firstLoad.value, ruleActive: ruleActive.value,
      rotationSignal: rotationSignal.value,
    }
  }
  let last = read()

  return {
    getSnapshot() {
      if (changed) { last = read(); changed = false }
      return last
    },
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    start, stop, redeem, command, connect, navigate,
  }
}

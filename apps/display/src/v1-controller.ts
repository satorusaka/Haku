import { errorMessage, RequestError, newId } from '@haku/browser'
import { displayV1 } from '@haku/browser/v1'
import { checkWidgetFormat, isFormatMismatch, readSnapshot } from '@haku/browser/widget-runtime'
import { v1DisplaySettingsSubprotocol, v1DisplayStreamSchema, v1DisplaySubprotocol } from '@haku/contracts'
import type { V1Command, V1Navigation, V1RuntimeSnapshot as V1RuntimeSnapshot } from '@haku/contracts'
import { registerIcons, registerImages } from '@haku/renderer-react'
import { reloadForUpdate } from './app-update.ts'
import { clearV1Display, identifyV1Display, loadV1Display, saveV1Display } from './v1Cache.ts'
import { v1Sync } from './v1Sync.ts'
import { actionKey, v1DisplayView } from './v1View.ts'
import type { V1DisplayView } from './v1View.ts'

/** A widget's command: which placed widget, and the input, action and arguments its control asked for. */
/** `resourceId`: the entry of a list input the command acts on (HAK-482). */
export type DisplayCommand = { instanceId: string; inputKey: string; action: string; args: Record<string, number | boolean | string>; resourceId?: string; /** The list row whose button sent it (HAK-616). */ row?: string }
/**
 * A command the device did not carry out as asked. The widget drops what it showed and its state line shows the message
 * in the tone (doc 27), as v2's command outcome tags: FAILED is a danger, NO REPLY and MISMATCH warn, CANCELED is neutral.
 */
export class CommandRefused extends Error {
  readonly tone: 'warning' | 'danger' | 'neutral'
  constructor(message: string, tone: 'warning' | 'danger' | 'neutral') {
    super(message)
    this.name = 'CommandRefused'
    this.tone = tone
  }
}
const outcome = {
  different: ['Mismatch', 'warning'], failed: ['Failed', 'danger'], unknown: ['No reply', 'warning'], canceled: ['Canceled', 'neutral'],
} as const

// update: the server needs a newer display (R16). retired: the Owner retired this display (R17).
type Mode = 'starting' | 'pairing' | 'waiting' | 'live' | 'offline' | 'update' | 'retired'
type Session = Awaited<ReturnType<typeof displayV1.session>>
type Settled = Exclude<V1Command['status'], 'accepted' | 'dispatching'>
type Pending = { deadline: number; settle: (status: Settled) => void }
/** How long a display waits before it asks again for pages it couldn't read. Each try loads the whole snapshot. */
const incompatibleRetryMs = 30_000
const settledStatuses = new Set<string>(['confirmed', 'different', 'failed', 'unknown', 'canceled'])

/** onSettings runs for each settings frame: the server's display settings or household schedule changed (ADR-030). */
export function createV1DisplayController(displayId: string, { onSettings }: { onSettings?: (versions: { version: number; householdVersion: number; photosVersion?: string }) => void } = {}) {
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
  // Why this browser needs pairing again: its pairing ended, or the Owner retired its display.
  const unpaired = cell<'ended' | 'retired' | undefined>(undefined)
  const snapshot = cell<V1RuntimeSnapshot | undefined>(undefined)
  const displayName = cell<string | undefined>(undefined)
  // True while the first snapshot of a paired display loads with nothing cached yet (R19).
  const firstLoad = cell(false)
  // True when Smart rotate chose the current page (R11); idle return leaves it alone.
  const ruleActive = cell(false)
  // What chose the page, for the R11 label; undefined when nothing did or the server didn't say.
  const rotationSignal = cell<V1Navigation['signal']>(undefined)
  // Commands waiting for their outcome. The renderer streams and coalesces each control's commands itself (HAK-290),
  // so the display only sends each one and answers when it settles.
  const timers = new Map<string, Pending>()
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
  // A state frame only moves live values, and saving the whole snapshot (a structured clone into IndexedDB) cost about
  // 50 ms on a kiosk each time, every few seconds. Those saves are coalesced to one a minute; a full load saves at once.
  let cacheTimer: number | undefined
  let cacheLatest: (() => void) | undefined
  function cacheSnapshot(identity: NonNullable<typeof session>, next: V1RuntimeSnapshot, now: boolean) {
    const save = () => void saveV1Display(identity, next).catch(cacheError)
    if (now) { cancelCacheSave(); save(); return }
    cacheLatest = save
    cacheTimer ??= window.setTimeout(() => { const latest = cacheLatest; cancelCacheSave(); latest?.() }, 60_000)
  }
  function cancelCacheSave() {
    window.clearTimeout(cacheTimer)
    cacheTimer = undefined
    cacheLatest = undefined
  }

  function show(next: V1DisplayView) {
    if (!next.pageIds.includes(pageId.value ?? '')) pageId.value = next.homePageId
    view.value = next
  }

  function clearCommands() {
    for (const pending of [...timers.values()]) pending.settle('canceled')
    timers.clear()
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
      cancelCacheSave()
      if (session) void clearV1Display(session.pairingId, true).catch(cacheError)
    } else {
      // Drawings for the icons the server sent (HAK-300) go in before the widgets draw.
      if (nextSnapshot.icons) registerIcons(nextSnapshot.icons)
      if (nextSnapshot.images) registerImages(nextSnapshot.images)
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
      if (session) cacheSnapshot(session, nextSnapshot, fresh)
    }
    ready.value = true
    retryDelay = 600
  }

  const sync = v1Sync({
    load: (revisionId, signal) => readSnapshot(revisionId, AbortSignal.any([signal, AbortSignal.timeout(8000)])),
    apply(snapshot, fresh) { try { apply(snapshot, fresh) } catch { reconnect() } },
    loading() {
      ready.value = false
      clearCommands()
      if (mode.value === 'update') return
      if (!view.value) firstLoad.value = true
      status.value = 'Updating display…'
    },
    failed(error) {
      if (isFormatMismatch(error) || (error instanceof RequestError && error.status === 426)) incompatible(error)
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

  /**
   * The server's answer isn't one this display can read. A later publish or a server update can fix that with nobody at
   * the screen, so it keeps trying, and the message stays until a try works or fails in another way.
   */
  function incompatible(error: unknown) {
    stopConnection()
    offline()
    mode.value = 'update'
    status.value = errorMessage(error)
    retry = window.setTimeout(() => { void connect() }, incompatibleRetryMs)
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
    unpaired.value = 'retired'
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
    if (revoked) unpaired.value = 'ended'
    mode.value = 'pairing'
    if (pairingId) await clearV1Display(pairingId).catch(cacheError)
  }

  async function connect() {
    if (stopped) return
    stopConnection()
    const attempt = new AbortController()
    connection = attempt
    try {
      // The server restarts to update, which drops the stream, so each connection may meet a newer app than this page's.
      if (await reloadForUpdate()) { stop(); return }
      if (attempt.signal.aborted || stopped) return
      // A server on another widget format can't feed this display: say so rather than draw nothing.
      await checkWidgetFormat()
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
      if (mode.value !== 'update') {
        mode.value = view.value ? 'offline' : 'starting'
        status.value = wasLive ? 'Reconnecting' : 'Connecting to Haku…'
      }
      const url = new URL('/api/v1/runtime/stream', location.href)
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
      // A browser can't set headers on a WebSocket, so the stream declares the widget format in its query.
      url.searchParams.set('widgetFormat', '1')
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
          // The Owner pressed Reload screen in Studio (HAK-412): load the app again from the start.
          if (frame.type === 'reload') { stop(); location.reload() }
          if (frame.type === 'settings') onSettings?.({ version: frame.version, householdVersion: frame.householdVersion, photosVersion: frame.photosVersion })
          if (frame.type === 'command.result' && view.value?.revisionId === frame.revisionId) {
            timers.get(frame.commandId)?.settle(frame.outcome)
          }
        } catch { active.close() }
      }
    } catch (error) {
      if (attempt.signal.aborted || stopped) return
      if (error instanceof RequestError && error.status === 410) {
        void ended(error)
      } else if (error instanceof RequestError && error.status === 401) {
        void requirePairing(false)
      } else if (isFormatMismatch(error) || (error instanceof RequestError && error.status === 426)) {
        incompatible(error)
      } else reconnect()
    }
  }

  /**
   * Send one widget command. Resolves once the device confirms it, and rejects when it was refused, failed, ended
   * somewhere else, or got no reply, so the widget drops the value it showed and marks the control (doc 27).
   */
  function command(intent: DisplayCommand): Promise<void> {
    const { instanceId } = intent
    const current = view.value
    if (!ready.value || !current?.allowedActions.get(instanceId)?.has(actionKey(intent.inputKey, intent.action, intent.resourceId))) {
      return Promise.reject(new CommandRefused('Not allowed', 'danger'))
    }
    const id = newId()
    const revisionId = current.revisionId
    return new Promise<void>((resolve, reject) => {
      const settle = (result: Settled | CommandRefused) => {
        const pending = timers.get(id)
        if (!pending) return
        window.clearTimeout(pending.deadline)
        timers.delete(id)
        if (result === 'confirmed') resolve()
        else reject(result instanceof CommandRefused ? result : new CommandRefused(outcome[result][0], outcome[result][1]))
      }
      // No result frame in 8 s: ask once, then count it as no reply.
      const deadline = window.setTimeout(async () => {
        const result = await displayV1.command(id, AbortSignal.timeout(2000)).catch(() => undefined)
        settle(result && settledStatuses.has(result.status) ? result.status as Settled : 'unknown')
      }, 8000)
      timers.set(id, { deadline, settle })
      displayV1.sendCommand({ ...intent, commandId: id, revisionId }, AbortSignal.timeout(6000)).then(accepted => {
        if (settledStatuses.has(accepted.status)) settle(accepted.status as Settled)
      }, error => {
        if (!timers.has(id)) return
        // The server's refusal in v2's words: not allowed, busy, or rejected; anything else failed.
        const refused = !(error instanceof RequestError) || error.status >= 500 ? 'failed'
          : error.problem.code === 'CONTROL_NOT_ALLOWED' ? new CommandRefused('Not allowed', 'danger')
            : error.status === 429 ? new CommandRefused('Busy', 'warning') : new CommandRefused('Rejected', 'danger')
        settle(refused)
        if (!(error instanceof RequestError)) return
        if (error.status === 410) void ended(error)
        else if (error.problem.code === 'REVISION_CHANGED') reconnect()
      })
    })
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
        if (cached.snapshot.icons) registerIcons(cached.snapshot.icons)
        if (cached.snapshot.images) registerImages(cached.snapshot.images)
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
      unpaired: unpaired.value,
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
    start, stop, command, connect, navigate,
  }
}

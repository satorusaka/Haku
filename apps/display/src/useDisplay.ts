import { onMounted, onUnmounted, ref, shallowRef } from 'vue'
import { api, errorMessage, RequestError } from '@haku/browser'
import { displayFrameSchema, displaySessionSchema, publishedDisplaySchema } from '@haku/contracts'
import type { CommandOutcome, DisplaySession, PowerIntent } from '@haku/contracts'
import type { PowerFeedback } from '@haku/renderer'
import { clearDisplay, identifyDisplay, loadDisplay, retainReports, saveDisplay } from './cache.ts'
import type { SavedDisplay } from './cache.ts'
import { revisionSync, staleWidgets } from './revisionSync.ts'
import type { DisplayView } from './revisionSync.ts'

type Mode = 'starting' | 'pairing' | 'waiting' | 'live' | 'offline'
type Pending = { commandId: string; pendingTimer: number; deadline: number }
const commandMessages: Record<CommandOutcome, string> = {
  confirmed: '', different: 'Different state.', failed: 'Command failed.', unconfirmed: 'Result unconfirmed.',
}

export function useDisplay(displayId: string) {
  const mode = ref<Mode>('starting')
  const view = shallowRef<DisplayView>()
  const pageId = ref<string>()
  const status = ref('Connecting to Haku…')
  const ready = ref(false)
  const cacheAvailable = ref(true)
  const pairError = ref('')
  const pairing = ref(false)
  const token = ref(new URLSearchParams(location.hash.slice(1)).get('pair'))
  const feedback = shallowRef(new Map<string, PowerFeedback>())
  const outstanding = new Map<string, Pending>()
  let session: DisplaySession | undefined
  let saved: SavedDisplay | undefined
  let attempt = 0
  let socket: WebSocket | undefined
  let retry: number | undefined
  let watchdog: number | undefined
  let retryDelay = 600
  let stopped = false

  function updateFeedback(id: string, entry?: PowerFeedback) {
    const next = new Map(feedback.value)
    if (entry) next.set(id, entry)
    else next.delete(id)
    feedback.value = next
  }
  function clearCommands() {
    for (const command of outstanding.values()) {
      window.clearTimeout(command.pendingTimer)
      window.clearTimeout(command.deadline)
    }
    outstanding.clear()
    feedback.value = new Map()
  }
  function show(next: DisplayView) {
    const { config } = next.config
    if (!config.pages.some(({ id }) => id === pageId.value)) pageId.value = config.homePageId
    view.value = next
  }
  function cacheError() { cacheAvailable.value = false }
  const sync = revisionSync({
    displayId,
    load: async (id, signal) => publishedDisplaySchema.parse(await api(`/display/config?revisionId=${encodeURIComponent(id)}`, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
    })),
    loading: () => {
      ready.value = false
      if (view.value) show({ ...view.value, widgets: staleWidgets(view.value.widgets) })
      clearCommands()
      status.value = 'Updating display…'
    },
    failed: () => reconnect(),
    apply(next) {
      ready.value = true
      retryDelay = 600
      if (next) {
        if (next.config.revisionId !== view.value?.config.revisionId) clearCommands()
        show(next)
        if (session) {
          saved = { pairingId: session.pairingId, ...retainReports(next, saved) }
          void saveDisplay(session.pairingId, saved).catch(cacheError)
        }
        mode.value = 'live'
        status.value = 'Connected'
      } else {
        view.value = undefined
        mode.value = 'waiting'
        status.value = 'Waiting for a publication'
        if (session) void clearDisplay(session.pairingId, true).catch(cacheError)
        saved = undefined
        clearCommands()
      }
    },
  })

  function stopConnection() {
    const generation = ++attempt
    sync.stop()
    ready.value = false
    clearCommands()
    window.clearTimeout(watchdog)
    window.clearTimeout(retry)
    socket?.close()
    socket = undefined
    return generation
  }
  function removeFragment() {
    if (location.hash) history.replaceState(null, '', location.pathname + location.search)
    token.value = null
  }
  function offline() {
    const offlineView = saved ?? view.value
    if (offlineView) show({ config: offlineView.config, widgets: staleWidgets(offlineView.widgets) })
    mode.value = 'offline'
    status.value = 'Offline'
  }
  function reconnect() {
    stopConnection()
    offline()
    retry = window.setTimeout(() => { void connect() }, retryDelay)
    retryDelay = Math.min(15000, retryDelay * 2)
  }
  async function returnToPairing(revoked: boolean) {
    stopConnection()
    const pairingId = session?.pairingId ?? saved?.pairingId
    session = undefined
    saved = undefined
    view.value = undefined
    sync.seed(undefined)
    if (pairingId) await clearDisplay(pairingId).catch(cacheError)
    if (stopped) return
    mode.value = 'pairing'
    if (revoked) {
      pairError.value = 'This pairing has ended. Ask the owner for a fresh link.'
      // The fragment may contain a new link when the old cookie has just been revoked.
    }
  }

  function finish(instanceId: string, message: string) {
    const current = outstanding.get(instanceId)
    if (!current) return
    window.clearTimeout(current.pendingTimer)
    window.clearTimeout(current.deadline)
    outstanding.delete(instanceId)
    updateFeedback(instanceId, message ? { message } : undefined)
  }
  async function connect() {
    const generation = stopConnection()
    try {
      const result = displaySessionSchema.parse(await api('/display/session', { signal: AbortSignal.timeout(5000) }))
      if (attempt !== generation || stopped) return
      if (result.displayId !== displayId) {
        void returnToPairing(false)
        return
      }
      if ((saved && result.pairingId !== saved.pairingId) || (session && result.pairingId !== session.pairingId)) {
        const pairingId = saved?.pairingId ?? session?.pairingId
        saved = undefined
        view.value = undefined
        sync.seed(undefined)
        if (pairingId) void clearDisplay(pairingId).catch(cacheError)
      }
      session = result
      void identifyDisplay(displayId, result.pairingId).catch(cacheError)
      removeFragment()
      if (saved) {
        sync.seed(saved.config)
        if (!view.value) show({ config: saved.config, widgets: staleWidgets(saved.widgets) })
      }
      if (view.value) show({ ...view.value, widgets: staleWidgets(view.value.widgets) })
      mode.value = view.value ? 'offline' : 'waiting'
      status.value = 'Connecting to Haku…'
      const url = new URL('/api/v1/display/stream', location.href)
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
      const active = new WebSocket(url)
      socket = active
      let seq = 0
      const armWatchdog = () => {
        window.clearTimeout(watchdog)
        watchdog = window.setTimeout(() => { if (attempt === generation && !stopped) reconnect() }, 45000)
      }
      armWatchdog()
      active.onclose = () => { if (attempt === generation && !stopped) reconnect() }
      active.onerror = () => active.close()
      active.onmessage = (event) => {
        if (attempt !== generation || stopped) return
        try {
          const frame = displayFrameSchema.parse(JSON.parse(event.data))
          if (frame.seq <= seq || (seq === 0 && !['display.state', 'display.revoked'].includes(frame.type))) return
          seq = frame.seq
          armWatchdog()
          if (frame.type === 'display.revoked' && frame.pairingId === session?.pairingId) void returnToPairing(true)
          if (frame.type === 'display.state') sync.receive(frame)
          if (frame.type === 'command.result' && frame.revisionId === view.value?.config.revisionId) {
            for (const [instanceId, current] of outstanding) {
              if (current.commandId === frame.commandId) finish(instanceId, commandMessages[frame.outcome])
            }
          }
        } catch { active.close() }
      }
    } catch (error) {
      if (attempt !== generation || stopped) return
      if (error instanceof RequestError && ['PAIRING_REQUIRED', 'PAIRING_REVOKED'].includes(error.problem.code)) {
        void returnToPairing(error.problem.code === 'PAIRING_REVOKED')
      } else reconnect()
    }
  }

  async function redeem() {
    if (!token.value || pairing.value) return
    pairing.value = true
    pairError.value = ''
    try {
      await api('/pairings/redeem', { method: 'POST', body: { displayId, token: token.value } })
      removeFragment()
      await clearDisplay().catch(cacheError)
      saved = undefined
      await connect()
    } catch (error) { pairError.value = errorMessage(error) }
    finally { pairing.value = false }
  }

  async function command(intent: PowerIntent) {
    const revisionId = view.value?.config.revisionId
    if (!ready.value || !revisionId || outstanding.has(intent.instanceId)) return
    const commandId = crypto.randomUUID()
    const instanceId = intent.instanceId
    updateFeedback(instanceId, { requested: intent.args.isOn })
    const pendingTimer = window.setTimeout(() => {
      if (outstanding.get(instanceId)?.commandId === commandId) updateFeedback(instanceId, { requested: intent.args.isOn, pending: true })
    }, 300)
    const deadline = window.setTimeout(() => {
      if (outstanding.get(instanceId)?.commandId !== commandId) return
      finish(instanceId, commandMessages.unconfirmed)
      // Keep the last report visible while reconnect obtains current provider state.
      if (socket?.readyState === WebSocket.OPEN) socket.close()
    }, 8000)
    outstanding.set(instanceId, { commandId, pendingTimer, deadline })
    try {
      await api('/display/commands', { method: 'POST', body: { ...intent, revisionId, commandId }, signal: AbortSignal.timeout(6000) })
    } catch (error) {
      if (outstanding.get(instanceId)?.commandId !== commandId) return
      if (error instanceof RequestError && error.problem.code === 'PAIRING_REVOKED') void returnToPairing(true)
      else if (error instanceof RequestError && error.problem.code === 'REVISION_CHANGED') reconnect()
      else if (error instanceof RequestError && (error.status < 500 || error.problem.code === 'RESOURCE_UNAVAILABLE')) {
        finish(instanceId, error.problem.code === 'CONTROL_DENIED' ? 'Control not allowed.' : 'Command rejected.')
      }
    }
  }
  function whenOnline() { if (mode.value === 'offline') void connect() }
  onMounted(async () => {
    saved = await loadDisplay(displayId).catch(() => { cacheError(); return undefined })
    if (stopped) return
    window.addEventListener('online', whenOnline)
    void connect()
  })
  onUnmounted(() => {
    stopped = true
    stopConnection()
    window.removeEventListener('online', whenOnline)
  })
  return { mode, view, pageId, status, ready, cacheAvailable, pairError, pairing, token, feedback, redeem, command, connect }
}

import { RequestError } from '@haku/browser'
import { displayV1 } from '@haku/browser/v1'
import { defaultDisplaySettings, v1RuntimeSettingsSchema } from '@haku/contracts'
import type { V1DisplaySettings, V1RuntimeSettings } from '@haku/contracts'

// Display settings live on the server (ADR-030). The display keeps the last copy in browser storage so it looks
// the same offline, reads them again when a settings frame says they changed, and saves changes made on the device.

type Api = Pick<typeof displayV1, 'settings' | 'saveSettings' | 'importSettings' | 'reportViewport'>
type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem'>

/** Values displays kept in browser storage before ADR-030, imported once and then removed. */
export const legacyKeys = ['haku-brightness', 'haku-fill', 'haku-orientation', 'haku-idle-return'] as const

export type SettingsState = {
  /** The last settings read from the server, or undefined before the first read on a new browser. */
  runtime: V1RuntimeSettings | undefined
  /** What the display shows: the server's settings with any change still saving, or the defaults. */
  settings: V1DisplaySettings
  saving: boolean
  error: string
}

export function readLegacySettings(storage: Storage, displayId: string) {
  const read = (key: string) => {
    try { return storage.getItem(`${key}:${displayId}`) } catch { return null }
  }
  const local: Record<string, unknown> = {}
  const brightness = Number(read('haku-brightness'))
  if (read('haku-brightness') !== null && Number.isFinite(brightness) && brightness >= 30 && brightness <= 100) local.brightness = Math.round(brightness)
  const fill = read('haku-fill')
  if (fill === 'screen' || fill === 'profile') local.fill = fill
  const orientation = read('haku-orientation')
  if (orientation === 'auto' || orientation === 'landscape' || orientation === 'portrait') local.orientation = orientation
  const idle = Number(read('haku-idle-return'))
  if (read('haku-idle-return') !== null && (idle === 0 || (Number.isInteger(idle) && idle >= 15 && idle <= 3600))) local.idleReturnSeconds = idle
  return local
}

export function createV1SettingsStore(displayId: string, { api = displayV1, storage = globalThis.localStorage }: { api?: Api; storage?: Storage } = {}) {
  const cacheKey = `haku-settings:${displayId}`
  const listeners = new Set<() => void>()
  let pending: V1DisplaySettings | undefined
  let queue = Promise.resolve()
  let reading: Promise<void> | undefined
  let viewportTimer: ReturnType<typeof setTimeout> | undefined
  let reportedViewport = ''
  let state: SettingsState = { runtime: cached(), settings: defaultDisplaySettings, saving: false, error: '' }
  state = { ...state, settings: state.runtime?.settings ?? defaultDisplaySettings }

  function cached() {
    try {
      const value = storage.getItem(cacheKey)
      return value ? v1RuntimeSettingsSchema.parse(JSON.parse(value)) : undefined
    } catch { return undefined }
  }
  function set(next: Partial<SettingsState>) {
    state = { ...state, ...next }
    state = { ...state, settings: pending ?? state.runtime?.settings ?? defaultDisplaySettings }
    listeners.forEach(listener => listener())
  }
  function keep(runtime: V1RuntimeSettings) {
    try { storage.setItem(cacheKey, JSON.stringify(runtime)) } catch { /* The cache is optional. */ }
    set({ runtime })
  }

  /** Reads the settings again. Old local values are sent first, once, and then removed. */
  function refresh() {
    reading ??= (async () => {
      try {
        const local = readLegacySettings(storage, displayId)
        const runtime = Object.keys(local).length ? await api.importSettings(local) : await api.settings()
        if (Object.keys(local).length) {
          for (const key of legacyKeys) {
            try { storage.removeItem(`${key}:${displayId}`) } catch { /* Nothing to remove. */ }
          }
        }
        keep(runtime)
      } catch {
        // Offline or unpaired: keep showing the saved copy.
      } finally {
        reading = undefined
      }
    })()
    return reading
  }

  /** A settings frame: read again only when the server has a newer version than this display. */
  function changed(versions: { version: number; householdVersion: number }) {
    const runtime = state.runtime
    if (!runtime || runtime.version !== versions.version || runtime.householdVersion !== versions.householdVersion) return refresh()
    return Promise.resolve()
  }

  /** The schedule covers a week; read again when it no longer reaches tomorrow. */
  function refreshSchedule(now = new Date()) {
    const last = state.runtime?.schedule.days.at(-1)?.date
    const tomorrow = new Date(now.getTime() + 36 * 3600_000).toISOString().slice(0, 10)
    if (!last || last < tomorrow) return refresh()
    return Promise.resolve()
  }

  /** Saves a change made on this display. A change saved meanwhile in Studio is read, and this one applied over it. */
  function save(change: Partial<V1DisplaySettings>) {
    pending = { ...state.settings, ...change }
    set({ saving: true, error: '' })
    const run = async () => {
      for (let attempt = 0; attempt < 2; attempt++) {
        const base = state.runtime
        try {
          const next = { ...(base?.settings ?? defaultDisplaySettings), ...change }
          keep(await api.saveSettings(base?.version ?? 0, next))
          return
        } catch (error) {
          if (error instanceof RequestError && error.status === 409 && error.problem.code === 'SETTINGS_CHANGED' && attempt === 0) {
            await refresh()
            continue
          }
          throw error
        }
      }
    }
    queue = queue.then(run).then(
      () => { pending = undefined; set({ saving: false }) },
      error => {
        pending = undefined
        set({ saving: false, error: error instanceof RequestError ? error.message : 'Couldn’t save. Check the connection and try again.' })
      },
    )
    return queue
  }

  /** Tells the server this screen's size, a few seconds after it settles, so Studio can offer it as a preset. */
  function reportViewport(width: number, height: number) {
    const key = `${Math.round(width)}x${Math.round(height)}`
    clearTimeout(viewportTimer)
    if (key === reportedViewport) return
    viewportTimer = setTimeout(() => {
      api.reportViewport(Math.round(width), Math.round(height)).then(() => { reportedViewport = key }, () => undefined)
    }, 3000)
  }

  /** Forgets the saved copy, when the display is retired or paired to another display. */
  function clear() {
    try { storage.removeItem(cacheKey) } catch { /* Nothing to remove. */ }
    pending = undefined
    set({ runtime: undefined, error: '' })
  }

  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    refresh, changed, refreshSchedule, save, reportViewport, clear,
    stop() { clearTimeout(viewportTimer) },
  }
}

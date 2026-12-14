type ClockDocument = Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener' | 'defaultView'>
type Schedule = (callback: () => void, delay: number) => () => void
type MinuteClock = {
  subscribe: (listener: () => void) => () => void
  getSnapshot: () => number | undefined
}

const minute = 60_000
const disabled: MinuteClock = { subscribe: () => () => {}, getSnapshot: () => undefined }
const clocks = new WeakMap<Document, MinuteClock>()

function scheduleTimeout(callback: () => void, delay: number) {
  const timer = setTimeout(callback,delay)
  return () => clearTimeout(timer)
}

export function createMinuteClock(
  document: ClockDocument, now: () => number = () => Date.now(), schedule: Schedule = scheduleTimeout,
): MinuteClock {
  const listeners = new Set<() => void>()
  let snapshot: number | undefined
  let cancelTimer: (() => void) | undefined

  function stopTimer() {
    cancelTimer?.()
    cancelTimer = undefined
  }

  function sync() {
    stopTimer()
    if (!listeners.size || document.visibilityState === 'hidden') return

    const time = now()
    const wallMinute = Math.floor(time / minute) * minute
    cancelTimer = schedule(sync,wallMinute + minute - time)
    if (snapshot === wallMinute) return
    snapshot = wallMinute
    listeners.forEach(notify => notify())
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      const notify = () => listener()
      listeners.add(notify)
      if (listeners.size === 1) {
        document.addEventListener('visibilitychange',sync)
        document.defaultView?.addEventListener('pageshow',sync)
        document.defaultView?.addEventListener('focus',sync)
        sync()
      }
      return () => {
        if (!listeners.delete(notify) || listeners.size) return
        document.removeEventListener('visibilitychange',sync)
        document.defaultView?.removeEventListener('pageshow',sync)
        document.defaultView?.removeEventListener('focus',sync)
        stopTimer()
        snapshot = undefined
      }
    },
  }
}

/** A visibility-aware clock shared only by active consumers in the same document. */
export function documentMinuteClock(document: Document, enabled: boolean): MinuteClock {
  if (!enabled) return disabled
  let clock = clocks.get(document)
  if (!clock) {
    clock = createMinuteClock(document)
    clocks.set(document,clock)
  }
  return clock
}

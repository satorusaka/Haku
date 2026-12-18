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

/** A clock's current period: listeners hear about a new `snapshot`, and the clock wakes again at `next`. */
type Period = { snapshot: number; next: number }

function createPeriodClock(document: ClockDocument, period: (time: number) => Period, now: () => number,
  schedule: Schedule): MinuteClock {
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
    const current = period(time)
    cancelTimer = schedule(sync,current.next - time)
    if (snapshot === current.snapshot) return
    snapshot = current.snapshot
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

export function createMinuteClock(
  document: ClockDocument, now: () => number = () => Date.now(), schedule: Schedule = scheduleTimeout,
): MinuteClock {
  return createPeriodClock(document,time => {
    const wallMinute = Math.floor(time / minute) * minute
    return { snapshot: wallMinute, next: wallMinute + minute }
  },now,schedule)
}

/**
 * Milliseconds from `time` to the next midnight in `timeZone`. On a day with a daylight-saving change this can be an
 * hour off; the clock then wakes, finds the same date and waits again, so it never notifies early.
 */
const wallClocks = new Map<string, Intl.DateTimeFormat>()
export function untilMidnight(time: number, timeZone: string): number {
  let wall = wallClocks.get(timeZone)
  if (!wall) wallClocks.set(timeZone, wall = new Intl.DateTimeFormat('en-GB',{timeZone,hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}))
  const parts = wall.formatToParts(time)
  const get = (type: string) => Number(parts.find(part => part.type === type)?.value)
  const elapsed = ((get('hour') * 60 + get('minute')) * 60 + get('second')) * 1000 + ((time % 1000) + 1000) % 1000
  return Math.max(1000, 86_400_000 - elapsed)
}

/**
 * A clock for widgets that read only date fields (HAK-287): it notifies once a day, at local midnight in the household
 * time zone. The snapshot is the start of the minute it woke in, so clock fields derive the new date from it.
 */
export function createMidnightClock(
  document: ClockDocument, timeZone: string, now: () => number = () => Date.now(), schedule: Schedule = scheduleTimeout,
): MinuteClock {
  const date = new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'})
  let day: string | undefined
  let snapshot = 0
  return createPeriodClock(document,time => {
    const today = date.format(time)
    if (today !== day) { day = today; snapshot = Math.floor(time / minute) * minute }
    return { snapshot, next: time + untilMidnight(time,timeZone) }
  },now,schedule)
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

const midnightClocks = new WeakMap<Document, Map<string, MinuteClock>>()
/**
 * The clock a widget's demand asks for (`sceneClockDemand`): the shared minute clock, a shared midnight clock in the
 * household time zone, or none.
 */
export function documentClock(document: Document, demand: 'minute' | 'midnight' | undefined, timeZone: string): MinuteClock {
  if (demand === 'minute') return documentMinuteClock(document,true)
  if (demand !== 'midnight') return disabled
  let zones = midnightClocks.get(document)
  if (!zones) midnightClocks.set(document,zones = new Map())
  let clock = zones.get(timeZone)
  if (!clock) zones.set(timeZone,clock = createMidnightClock(document,timeZone))
  return clock
}

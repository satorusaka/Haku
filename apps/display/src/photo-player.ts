import type { PhotoSelection, PlaylistPhoto } from '@haku/contracts'

// Plays the photos behind one Photos background (HAK-546): which photo shows, when the next one comes, and which stay
// on the display for when Haku or the photo source can't be reached. No React and no DOM, so it's testable in Node.

/** Photos kept on the display beyond the one it shows. */
export const photosAhead = 20
/** How soon to try again while there is nothing to show. */
const retryMs = 30_000
/** Fetching ahead stops after this many photos in a row can't be had. */
const failuresAhead = 3

/** `asked` when someone tapped for this photo rather than its time having come. */
export type ShownPhoto = { photo: PlaylistPhoto; src: string; asked?: true }
export type PhotoPlay = {
  photos: PlaylistPhoto[]
  intervalMs: number
  /** Changes when `src` gives other addresses: another size or blur. */
  look: string
  src: (photo: PlaylistPhoto) => string
}

/** The photos shaped like the screen, or all of them when none are or the background doesn't mind. */
export function shapedLike(photos: PlaylistPhoto[], screen: { width: number; height: number }, orientation: PhotoSelection['orientation']) {
  if (orientation === 'any') return photos
  const wide = screen.width >= screen.height
  const fitting = photos.filter(photo => photo.width >= photo.height === wide)
  return fitting.length ? fitting : photos
}

type Timer = unknown
export function createPhotoPlayer({ key, storage, show, fetchAhead, keep, now = Date.now, timers = {
  set: (run: () => void, ms: number): Timer => setTimeout(run, Math.min(ms, 2 ** 31 - 1)), clear: (timer: Timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
} }: {
  /** Where this background's place is remembered across restarts. */
  key: string
  storage: Pick<Storage, 'getItem' | 'setItem'>
  /** Loads a photo ready to draw. False when it can't be had. */
  show: (src: string) => Promise<boolean>
  /** Saves a photo on the display for later. False when it can't be had. */
  fetchAhead: (src: string) => Promise<boolean>
  /** The addresses worth keeping: what shows now and what comes next. Only called once all of those are saved. */
  keep: (srcs: string[]) => void
  now?: () => number
  timers?: { set: (run: () => void, ms: number) => Timer; clear: (timer: Timer) => void }
}) {
  const listeners = new Set<() => void>()
  let play: PhotoPlay | undefined
  let shown: ShownPhoto | undefined
  /** Its place in the list, kept when it leaves the list so the next one follows on. */
  let index = 0
  let running = false
  let timer: Timer
  /** How long until the next photo, counted only while running. */
  let left = 0
  let since = 0
  /** Ids known to be on the display, in the order they play. */
  let saved: string[] = []
  /** Each list or change replaces the work under way for the one before. */
  let turn = 0
  let loading = false
  /** A photo that loaded while the pages moved; it shows once they rest. */
  let waiting: (() => void) | undefined
  /** The photo a tap is loading, so another tap goes on from there. */
  let heading: number | undefined

  function publish(next: ShownPhoto | undefined) {
    if (shown?.src === next?.src && shown?.photo === next?.photo) return
    shown = next
    listeners.forEach(listener => listener())
  }
  function remembered(): { id: string; index: number; at: number } | undefined {
    try {
      const value = JSON.parse(storage.getItem(key) ?? 'null')
      if (typeof value?.id === 'string' && Number.isInteger(value.index) && value.index >= 0 && typeof value.at === 'number') return value
    } catch { /* Start from the first photo. */ }
    return undefined
  }
  function remember(at: number) {
    if (!shown) return
    try { storage.setItem(key, JSON.stringify({ id: shown.photo.id, index, at })) } catch { /* Remembering is optional. */ }
  }

  function pause() {
    if (timer === undefined) return
    timers.clear(timer)
    timer = undefined
    left = Math.max(0, left - (now() - since))
  }
  /** Counts down to the next photo. Without one on screen it counts whether or not the pages rest. */
  function count() {
    pause()
    if (!play?.photos.length || loading || (shown && (!running || play.photos.length < 2))) return
    since = now()
    timer = timers.set(() => { timer = undefined; left = 0; void change(shown ? index + 1 : index) }, left)
  }

  /**
   * Shows the photo at `at` for `time`, or the first of the others that can be had: those saved here, then those after
   * it. `first` puts it on screen at once instead of waiting for the pages to rest.
   */
  async function change(at: number, { first = false, time = play!.intervalMs, asked }: { first?: boolean; time?: number; asked?: true } = {}) {
    const list = play!, { photos } = list
    const mine = ++turn
    loading = true
    heading = asked ? at : undefined
    waiting = undefined
    const start = at % photos.length
    const places = new Map(photos.map((photo, place) => [photo.id, place]))
    const kept = saved.map(id => places.get(id)).filter(place => place !== undefined).sort((a, b) => a - b)
    const after = kept.filter(place => place > start), before = kept.filter(place => place < start)
    const following = Array.from({ length: Math.min(failuresAhead, photos.length - 1) }, (_, step) => (start + step + 1) % photos.length)
    for (const place of new Set([start, ...after, ...before, ...following])) {
      const photo = photos[place]!
      const src = list.src(photo)
      if (!first && shown?.src === src) continue
      const ready = await show(src)
      if (mine !== turn) return
      if (!ready) continue
      const put = () => {
        waiting = undefined
        loading = false
        heading = undefined
        index = place
        left = place === start ? time : list.intervalMs
        publish({ photo, src, ...(asked ? { asked } : {}) })
        remember(now() - (list.intervalMs - left))
        count()
        void fill(mine)
      }
      // The first photo has nothing to interrupt; a change waits for the pages to rest.
      if (running || !shown || first) put()
      else waiting = put
      return
    }
    loading = false
    heading = undefined
    left = shown ? list.intervalMs : retryMs
    count()
  }

  /** Saves the photos that come next. What is saved already stays until all of them are. */
  async function fill(mine: number) {
    const { photos, src } = play!
    const window = Array.from({ length: Math.min(photosAhead + 1, photos.length) }, (_, step) => photos[(index + step) % photos.length]!)
    const ready = [window[0]!.id]
    let failures = 0
    for (const photo of window.slice(1)) {
      const got = await fetchAhead(src(photo))
      if (mine !== turn) return
      if (got) { failures = 0; ready.push(photo.id) }
      else if (++failures >= failuresAhead) break
    }
    // Out of reach, perhaps: keep the ones from before as well, to go round.
    if (failures) {
      saved = [...new Set([...saved, ...ready])]
      return
    }
    saved = ready
    keep(window.map(src))
  }

  return {
    getSnapshot: () => shown,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    /** What to play. The photo on screen stays while it is still listed. */
    set(next: PhotoPlay) {
      const before = play
      play = next
      const { photos } = next
      if (before?.look !== next.look) saved = []
      if (!photos.length) {
        turn++
        pause()
        loading = false
        waiting = undefined
        publish(undefined)
        keep([])
        return
      }
      pause()
      if (shown) {
        const place = photos.findIndex(photo => photo.id === shown!.photo.id)
        if (before && before.intervalMs !== next.intervalMs) left = Math.max(0, left + next.intervalMs - before.intervalMs)
        if (place < 0) { void change(index, { first: true }); return }
        index = place
        if (next.src(photos[place]!) !== shown.src) { void change(place, { first: true, time: left }); return }
        turn++
        loading = false
        waiting = undefined
        publish({ photo: photos[place]!, src: shown.src })
        count()
        void fill(turn)
        return
      }
      const last = remembered()
      if (!last) { void change(0); return }
      const place = photos.findIndex(photo => photo.id === last.id)
      const spent = now() - last.at
      const stays = place >= 0 && spent >= 0 && spent < next.intervalMs
      if (stays) void change(place, { time: next.intervalMs - spent })
      else void change(place >= 0 ? place + 1 : last.index)
    },
    /** Photos change only while this is true: the background is on screen and the pages rest. */
    run(next: boolean) {
      if (next === running) return
      pause()
      running = next
      if (running && waiting) { waiting(); return }
      count()
    },
    hasNext: () => shown !== undefined && play !== undefined && play.photos.length > 1,
    /** Goes on to the next photo now, for a tap. Each tap goes one further, also while a photo loads. */
    next() {
      if (!running || !shown || !play || play.photos.length < 2) return
      const { length } = play.photos
      const at = ((heading ?? index) + 1) % length
      pause()
      // Round past the photo on screen, so a tap always changes it.
      void change(at === index ? (at + 1) % length : at, { asked: true })
    },
    stop() {
      turn++
      pause()
      listeners.clear()
    },
  }
}

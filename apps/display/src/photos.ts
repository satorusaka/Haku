import { useEffect, useRef, useSyncExternalStore } from 'react'
import { displayV1 } from '@haku/browser/v1'
import type { PhotoPlaylist, V1Background, V1RuntimeSettings } from '@haku/contracts'
import { coverSize, sampleImageColor, type BackgroundPhoto } from '@haku/renderer-react'
import type { Motion } from './pager.tsx'
import { createPhotoPlayer, shapedLike, type PhotoPlay } from './photo-player.ts'

// Photos backgrounds on the display (HAK-546): one player for the display's own background and one for each page's.
// The service worker saves photos and their lists (sw.js); this decides which photos stay saved.

const cacheName = 'haku-display-photos'
const photoPath = /^\/api\/v1\/runtime\/photos\//
/** Low power changes photos every ten minutes at most: each one is decoded and drawn at full size. */
const lowPowerIntervalMs = 600_000
const listRetryMs = 30_000

type PhotosBackground = Extract<V1Background, { type: 'photos' }>
/** A page's id, or null for the display's own background. */
type Owner = string | null
type Look = { screen: { width: number; height: number }; pixelRatio: number; lowPower: boolean; smallImages: boolean }
type Wanted = { owner: Owner; background: PhotosBackground }

/** Loads a photo and reads its colour, so text over it has the right tone from its first frame. */
async function show(src: string) {
  const image = new Image()
  image.src = src
  try {
    await image.decode()
    sampleImageColor(src, image)
    return true
  } catch { return false }
}
/** Photos are fetched ahead one at a time, so a slow photo source or a small display isn't kept busy. */
let queue: Promise<unknown> = Promise.resolve()
function fetchAhead(src: string) {
  const fetched = queue.then(async () => {
    const response = await fetch(src)
    await response.arrayBuffer()
    return response.ok
  }).catch(() => false)
  queue = fetched
  return fetched
}

/** Drops the photos and lists saved for offline use, when the display is retired or unpaired. */
export async function clearPhotos() {
  if ('caches' in window) await caches.delete(cacheName).catch(() => undefined)
}

function createDisplayPhotos(displayId: string) {
  type Entry = { player: ReturnType<typeof createPhotoPlayer>; list?: PhotoPlaylist; listKey?: string; look?: string; background?: PhotosBackground; kept?: string[]; retry?: ReturnType<typeof setTimeout> }
  const entries = new Map<Owner, Entry>()
  const listeners = new Set<() => void>()
  let version = 0
  let wanted: Wanted[] = []
  let sources: V1RuntimeSettings['photos']
  let look: Look | undefined
  let active: Owner | undefined
  const changed = () => { version++; listeners.forEach(listener => listener()) }

  /** Every background has to say what it keeps before anything is dropped. */
  async function prune() {
    if (!('caches' in window) || [...entries.values()].some(entry => !entry.kept)) return
    const keep = new Set([...entries.values()].flatMap(entry => entry.kept!).map(src => new URL(src, location.origin).href))
    try {
      const cache = await caches.open(cacheName)
      for (const request of await cache.keys()) {
        if (photoPath.test(new URL(request.url).pathname) && !keep.has(request.url)) await cache.delete(request)
      }
    } catch { /* Saving photos is optional. */ }
  }
  function entryFor(owner: Owner) {
    let entry = entries.get(owner)
    if (!entry) {
      const created: Entry = { player: createPhotoPlayer({
        key: `haku-photos:${displayId}:${owner ?? ''}`, storage: localStorage, show, fetchAhead,
        keep: srcs => { created.kept = srcs; void prune() },
      }) }
      created.player.subscribe(changed)
      entries.set(owner, entry = created)
    }
    return entry
  }

  function play(entry: Entry) {
    if (!entry.list || !entry.background || !look) return
    const { background, list } = entry
    const { screen, lowPower, smallImages, pixelRatio } = look
    const size = coverSize(screen, pixelRatio, smallImages)
    const next = JSON.stringify([list.id, list.version, background.order, background.orientation, background.interval, background.blur, size, lowPower])
    if (entry.look === next) return
    entry.look = next
    entry.player.set({
      photos: shapedLike(list.photos, screen, background.orientation),
      intervalMs: Math.max(background.interval * 1000, lowPower ? lowPowerIntervalMs : 0),
      look: JSON.stringify([size, background.blur]),
      src: photo => displayV1.photoUrl(photo.id, size, background.blur),
    } satisfies PhotoPlay)
  }

  function update() {
    for (const [owner, entry] of entries) {
      if (wanted.some(item => item.owner === owner)) continue
      clearTimeout(entry.retry)
      entry.player.stop()
      entries.delete(owner)
    }
    for (const { owner, background } of wanted) {
      const entry = entryFor(owner)
      entry.background = background
      const source = sources?.backgrounds.find(item => item.pageId === owner)
      if (!source) { play(entry); continue }
      const key = `${source.playlistId}:${source.version}:${background.order}`
      if (entry.listKey === key) { play(entry); continue }
      entry.listKey = key
      clearTimeout(entry.retry)
      const read = () => void displayV1.photoPlaylist(source.playlistId, background.order).then(list => {
        if (entry.listKey !== key || entries.get(owner) !== entry) return
        // A list Haku hasn't asked its source for yet: the photo from before stays until it has.
        if (list.version === 0) return
        entry.list = list
        play(entry)
      }, () => {
        if (entry.listKey === key && entries.get(owner) === entry) entry.retry = setTimeout(read, listRetryMs)
      })
      read()
    }
    run()
    void prune()
  }
  function run() { for (const [owner, entry] of entries) entry.player.run(owner === active) }

  return {
    getSnapshot: () => version,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    set(next: { wanted: Wanted[]; sources: V1RuntimeSettings['photos']; look: Look }) {
      ({ wanted, sources, look } = next)
      update()
    },
    /** The background on screen with its pages at rest, or undefined while they move. */
    show(owner: Owner | undefined) { active = owner; run() },
    photo(owner: Owner): BackgroundPhoto | undefined {
      const shown = entries.get(owner)?.player.getSnapshot()
      return shown && { src: shown.src, focus: shown.photo.focus, playing: true }
    },
    stop() {
      for (const entry of entries.values()) { clearTimeout(entry.retry); entry.player.stop() }
      entries.clear()
    },
  }
}

/**
 * Plays the display's Photos backgrounds. Returns the photo a background shows now: a page's by its id, the display's
 * own by null. `current` is the page on screen, or null when that shows the display's own background.
 */
export function useDisplayPhotos({ displayId, background, pages, sources, look, current, motion }: {
  displayId: string
  background: V1Background | null
  pages: readonly { id: string; background: V1Background | null }[] | undefined
  sources: V1RuntimeSettings['photos']
  look: Look
  current: Owner | undefined
  motion: Motion
}) {
  const ref = useRef<ReturnType<typeof createDisplayPhotos>>(null)
  const photos = ref.current ??= createDisplayPhotos(displayId)
  useSyncExternalStore(photos.subscribe, photos.getSnapshot)
  const { screen, pixelRatio, lowPower, smallImages } = look
  useEffect(() => {
    // Until the pages are known, nothing says which of their saved photos to keep.
    if (!pages || !screen.width || !screen.height) return
    photos.set({
      wanted: [{ id: null, background }, ...pages].flatMap(({ id, background: own }) => own?.type === 'photos' ? [{ owner: id, background: own }] : []),
      sources, look: { screen: { width: screen.width, height: screen.height }, pixelRatio, lowPower, smallImages },
    })
  }, [photos, background, pages, sources, screen.width, screen.height, pixelRatio, lowPower, smallImages])
  useEffect(() => {
    const update = () => photos.show(motion.get() ? undefined : current)
    update()
    return motion.subscribe(update)
  }, [photos, current, motion])
  useEffect(() => () => photos.stop(), [photos])
  return (owner: Owner) => photos.photo(owner)
}

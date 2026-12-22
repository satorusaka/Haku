import { useEffect, useRef, useSyncExternalStore } from 'react'
import { displayV1 } from '@haku/browser/v1'
import type { PhotoPlaylist } from '@haku/contracts'
import { coverSize, sampleImageColor, type BackgroundPhoto } from '@haku/renderer-react'
import type { Motion } from './pager.tsx'
import type { PhotoOwner, PhotosShown } from './photo-owners.ts'
import { createPhotoPlayer, shapedLike, type PhotoPlay, type ShownPhoto } from './photo-player.ts'

// Photos on the display: one player for its own background, one for each page's (HAK-546) and one for each Photos widget
// (HAK-548), so no two change in step.
// The service worker saves photos and their lists (sw.js); this decides which photos stay saved.

const cacheName = 'haku-display-photos'
const photoPath = /^\/api\/v1\/runtime\/photos\//
/** Low power changes photos every ten minutes at most: each one is decoded and drawn at full size. */
const lowPowerIntervalMs = 600_000
const listRetryMs = 30_000

type Look = { pixelRatio: number; lowPower: boolean; smallImages: boolean }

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
  type Entry = { player: ReturnType<typeof createPhotoPlayer>; next: () => void; list?: PhotoPlaylist; listKey?: string; look?: string; shown?: PhotosShown; kept?: string[]; retry?: ReturnType<typeof setTimeout> }
  const entries = new Map<PhotoOwner, Entry>()
  /** The same object while a photo shows, so a widget isn't drawn again for nothing. */
  const photos = new WeakMap<ShownPhoto, BackgroundPhoto>()
  const listeners = new Set<() => void>()
  let version = 0
  let wanted: PhotosShown[] = []
  let look: Look | undefined
  let active: readonly PhotoOwner[] = []
  const changed = () => { version++; listeners.forEach(listener => listener()) }

  /** Each one has to say what it keeps before anything is dropped. */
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
  function entryFor(owner: PhotoOwner) {
    let entry = entries.get(owner)
    if (!entry) {
      const created: Entry = { player: createPhotoPlayer({
        key: `haku-photos:${displayId}:${owner}`, storage: localStorage, show, fetchAhead,
        keep: srcs => { created.kept = srcs; void prune() },
      }), next: () => created.player.next() }
      created.player.subscribe(changed)
      entries.set(owner, entry = created)
    }
    return entry
  }

  function play(entry: Entry) {
    if (!entry.list || !entry.shown || !look) return
    const { shown: { photos: { order, orientation, interval }, blur, box }, list } = entry
    const { lowPower, smallImages, pixelRatio } = look
    const size = coverSize(box, pixelRatio, smallImages)
    const next = JSON.stringify([list.id, list.version, order, orientation, interval, blur, size, lowPower])
    if (entry.look === next) return
    entry.look = next
    entry.player.set({
      photos: shapedLike(list.photos, box, orientation),
      intervalMs: Math.max(interval * 1000, lowPower ? lowPowerIntervalMs : 0),
      look: JSON.stringify([size, blur]),
      src: photo => displayV1.photoUrl(photo.id, size, blur),
    } satisfies PhotoPlay)
    changed()
  }

  function update() {
    for (const [owner, entry] of entries) {
      if (wanted.some(item => item.owner === owner)) continue
      clearTimeout(entry.retry)
      entry.player.stop()
      entries.delete(owner)
    }
    for (const shown of wanted) {
      const { owner, list: source, photos: { order }, widgetId } = shown
      const entry = entryFor(owner)
      entry.shown = shown
      if (!source) { play(entry); continue }
      const key = `${source.playlistId}:${source.version}:${order}`
      if (entry.listKey === key) { play(entry); continue }
      entry.listKey = key
      clearTimeout(entry.retry)
      const read = () => void displayV1.photoPlaylist(source.playlistId, order, widgetId).then(list => {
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
  function run() { for (const [owner, entry] of entries) entry.player.run(active.includes(owner)) }

  return {
    getSnapshot: () => version,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    set(next: { wanted: PhotosShown[]; look: Look }) {
      ({ wanted, look } = next)
      update()
    },
    /** Whose photos are on screen with the pages at rest: none while they move. */
    show(owners: readonly PhotoOwner[]) { active = owners; run() },
    photo(owner: PhotoOwner): BackgroundPhoto | undefined {
      const shown = entries.get(owner)?.player.getSnapshot()
      if (!shown) return undefined
      const { src, asked, photo: { focus, takenAt, place, album } } = shown
      if (!photos.has(shown)) photos.set(shown, { src, focus, takenAt, place, album, playing: true, quick: asked })
      return photos.get(shown)
    },
    /** Shows an owner's next photo (HAK-566), while it has more than one. The same function each time. */
    next(owner: PhotoOwner) {
      const entry = entries.get(owner)
      return entry?.player.hasNext() ? entry.next : undefined
    },
    stop() {
      for (const entry of entries.values()) { clearTimeout(entry.retry); entry.player.stop() }
      entries.clear()
    },
  }
}

/**
 * Plays everything on the display that shows photos. Returns the photo one of them shows now and what shows its next, by
 * its owner. `shown` is undefined until the pages are known, and `current` lists whose photos are on screen.
 */
export function useDisplayPhotos({ displayId, shown, look, current, motion }: {
  displayId: string
  shown: PhotosShown[] | undefined
  look: Look
  current: readonly PhotoOwner[]
  motion: Motion
}) {
  const ref = useRef<ReturnType<typeof createDisplayPhotos>>(null)
  const photos = ref.current ??= createDisplayPhotos(displayId)
  useSyncExternalStore(photos.subscribe, photos.getSnapshot)
  const { pixelRatio, lowPower, smallImages } = look
  useEffect(() => {
    // Until the pages are known, nothing says which of their saved photos to keep.
    if (shown) photos.set({ wanted: shown, look: { pixelRatio, lowPower, smallImages } })
  }, [photos, shown, pixelRatio, lowPower, smallImages])
  const onScreen = JSON.stringify(current)
  useEffect(() => {
    const update = () => photos.show(motion.get() ? [] : JSON.parse(onScreen) as PhotoOwner[])
    update()
    return motion.subscribe(update)
  }, [photos, onScreen, motion])
  useEffect(() => () => photos.stop(), [photos])
  return { photoFor: (owner: PhotoOwner) => photos.photo(owner), nextPhotoFor: (owner: PhotoOwner) => photos.next(owner) }
}

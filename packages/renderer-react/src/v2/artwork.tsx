import { useEffect, useState } from 'react'
import type { V2WidgetNode, V2WidgetPackage } from '@haku/contracts'

/** Artwork bindings work for the built-in and any Media template, regardless of the input's name. */
export function isMediaArtwork(source: { asset: string } | { bind: string }, inputs: V2WidgetPackage['inputs']) {
  if (!('bind' in source)) return false
  const [input, field, ...rest] = source.bind.split('.')
  return input !== undefined && field === 'artwork' && rest.length === 0 && inputs[input]?.capability === 'media.playback.v1'
}

/** Covers this page has shown loaded, so a remount (a page swiped back into view) shows its cover at once. */
const decoded = new Set<string>()

/**
 * A Media cover. A new `src` keeps the cover it replaces on screen until the new one has decoded, then swaps (with
 * `transition`, if any), so a track change never flashes the fallback. A cover that fails shows nothing, so the music
 * note under it shows.
 */
export function ArtworkImage({ src, lazy, transition }: { src: string; lazy?: boolean; transition?: V2WidgetNode['transition'] }) {
  // The cover on screen, and the src that failed if the latest one did.
  const [shown, setShown] = useState<string | undefined>(() => decoded.has(src) ? src : undefined)
  const [failed, setFailed] = useState<string>()
  const current = decoded.has(src) ? src : failed === src ? undefined : shown
  useEffect(() => {
    // A first cover loads in its own img below; a later one decodes off screen first.
    if (decoded.has(src) || shown === undefined) return
    let live = true
    const image = new Image()
    image.src = src
    const ready = typeof image.decode === 'function' ? image.decode()
      : new Promise<void>((resolve, reject) => { image.onload = () => resolve(); image.onerror = reject })
    ready.then(() => { decoded.add(src); if (live) setShown(src) }, () => {
      // The fallback shows, and the next cover loads in its place rather than bringing this one's predecessor back.
      if (live) { setFailed(src); setShown(undefined) }
    })
    return () => { live = false }
  // `shown` only says whether there is a cover to hold; the effect runs again for a new src.
  }, [src, shown === undefined])
  if (current === undefined) {
    if (shown !== undefined || failed === src) return null
    return <img alt="" src={src} loading={lazy ? 'lazy' : undefined} decoding="async"
      onLoad={() => { decoded.add(src); setShown(src) }} onError={() => setFailed(src)} />
  }
  const img = <img alt="" src={current} data-loaded decoding="async" />
  // The crossfade runs when the shown cover changes, not when a new src starts decoding. Without one the img stays a
  // direct child, as the artwork backdrop's styles expect.
  return transition ? <span key={current} className="hd2-tr" data-transition={transition}>{img}</span> : img
}

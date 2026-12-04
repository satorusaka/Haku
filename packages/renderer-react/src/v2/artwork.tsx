import { useState } from 'react'
import type { V2WidgetPackage } from '@haku/contracts'

/** Artwork bindings work for the built-in and any Media template, regardless of the input's name. */
export function isMediaArtwork(source: { asset: string } | { bind: string }, inputs: V2WidgetPackage['inputs']) {
  if (!('bind' in source)) return false
  const [input, field, ...rest] = source.bind.split('.')
  return input !== undefined && field === 'artwork' && rest.length === 0 && inputs[input]?.capability === 'media.playback.v1'
}

/** Key by source so each cover gets its own loading state. */
export function ArtworkImage({ src, lazy }: { src: string; lazy?: boolean }) {
  const [status, setStatus] = useState<'pending' | 'loaded' | 'failed'>('pending')
  if (status === 'failed') return null
  return <img alt="" src={src} data-loaded={status === 'loaded' || undefined} loading={lazy ? 'lazy' : undefined}
    decoding="async" onLoad={() => setStatus('loaded')} onError={() => setStatus('failed')} />
}

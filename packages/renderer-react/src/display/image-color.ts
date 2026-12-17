import { useEffect, useState } from 'react'


/** Colours sampled on this page, so a remount (a page swiped back into view) is tinted from its first render. */
const sampledColors = new Map<string, string>()

/**
 * The average colour of an image as #rrggbb, or undefined until one loads (or when it can't be read). A new url keeps
 * the colour of the last one until its own is sampled, so a track change doesn't flash the untinted surface; a url
 * that can't be loaded or read has no colour.
 */
export function useImageColor(url: string | undefined) {
  const [color, setColor] = useState<string>()
  const [unreadable, setUnreadable] = useState<string>()
  const known = url ? sampledColors.get(url) : undefined
  useEffect(() => {
    if (!url || known || typeof Image === 'undefined') return
    let live = true
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.onload = () => {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 8
        const draw = canvas.getContext('2d')
        if (!draw) return
        draw.drawImage(image, 0, 0, 8, 8)
        const data = draw.getImageData(0, 0, 8, 8).data
        let r = 0, g = 0, b = 0
        for (let i = 0; i < data.length; i += 4) { r += data[i]!; g += data[i + 1]!; b += data[i + 2]! }
        const n = data.length / 4
        const hex = '#' + [r, g, b].map(v => Math.round(v / n).toString(16).padStart(2, '0')).join('')
        sampledColors.set(url, hex)
        if (live) setColor(hex)
      } catch {
        // A cross-origin image without CORS can't be read: the system surface.
        if (live) setUnreadable(url)
      }
    }
    image.onerror = () => { if (live) setUnreadable(url) }
    image.src = url
    return () => { live = false }
  }, [url, known])
  return url && unreadable !== url ? known ?? color : undefined
}

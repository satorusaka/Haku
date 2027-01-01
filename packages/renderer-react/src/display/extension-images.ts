// An extension's own images (HAK-840), which its widgets name as `<extension id>:<image>`. The server tells a display
// where each one is, and draws it at the widths in `extensionImageWidths`.
import { extensionImageWidths, type V1ExtensionImage } from '@haku/contracts'

const registered = new Map<string, V1ExtensionImage>()
const listeners = new Set<() => void>()
let version = 0

/** Adds or replaces where images are, and redraws widgets that show them. */
export function registerImages(images: Readonly<Record<string, V1ExtensionImage>>) {
  let changed = false
  for (const [name, image] of Object.entries(images)) {
    const known = registered.get(name)
    if (known && known.src === image.src && known.dark === image.dark) continue
    registered.set(name, image)
    changed = true
  }
  if (!changed) return
  version++
  for (const listener of listeners) listener()
}

export const subscribeImages = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }
export const imagesVersion = () => version
export const extensionImage = (name: string) => registered.get(name)

/** The address of an image for a theme, at the smallest width the server draws that covers `pixels`. */
export function extensionImageSource(image: V1ExtensionImage, theme: 'light' | 'dark', pixels: number) {
  const width = extensionImageWidths.find(item => item >= pixels) ?? extensionImageWidths.at(-1)!
  const path = theme === 'dark' && image.dark ? image.dark : image.src
  return `${path}${path.includes('?') ? '&' : '?'}w=${width}`
}

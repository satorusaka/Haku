import { createHash } from 'node:crypto'
import { extensionImageLimits } from '@haku/contracts'
import type { V1ExtensionManifest } from '@haku/contracts'
import type { validateExtensionRelease } from '@haku/extension-host/release'
import sharp from 'sharp'
import { V1Problem } from '../../problem.ts'

type Checked = Awaited<ReturnType<typeof validateExtensionRelease>>
/** An image as Haku keeps it: its own WebP, at most `storedPixels` a side (HAK-840). */
export type DrawnImage = { digest: string; webp: Buffer; width: number; height: number }
/**
 * A checked release with its icon as Studio gets it: a WebP the server drew, never the publisher's file (HAK-592). Its
 * images are drawn again too.
 */
export type ExtensionRelease = Omit<Checked, 'iconFile' | 'images'> & { icon?: Buffer; images: Record<string, { file: DrawnImage; dark?: DrawnImage }> }

/** Studio's largest icon is 64 px, on screens of up to three pixels to one. */
const drawnPixels = 192

export async function drawIcon(file: Uint8Array, path: string) {
  try {
    return await sharp(file, { limitInputPixels: 512 * 512, failOn: 'error' }).resize(drawnPixels, drawnPixels).webp({ quality: 90 }).toBuffer()
  } catch {
    throw new V1Problem(422, 'INVALID_EXTENSION_ARTIFACT', 'Unprocessable Content', undefined,
      { issues: [{ path: '/' + path, code: 'INVALID', message: 'The icon is not a readable PNG.' }] })
  }
}

async function drawImage(data: Uint8Array, path: string): Promise<DrawnImage> {
  const side = extensionImageLimits.storedPixels
  try {
    const { data: webp, info } = await sharp(data, { limitInputPixels: extensionImageLimits.pixels ** 2, failOn: 'error' })
      .resize(side, side, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 90, alphaQuality: 100 }).toBuffer({ resolveWithObject: true })
    return { digest: createHash('sha256').update(webp).digest('hex'), webp, width: info.width, height: info.height }
  } catch {
    throw new V1Problem(422, 'INVALID_EXTENSION_ARTIFACT', 'Unprocessable Content', undefined,
      { issues: [{ path: '/' + path, code: 'INVALID', message: 'The image is not a readable PNG or WebP.' }] })
  }
}

export async function withDrawnIcon({ iconFile, images, ...release }: Checked): Promise<ExtensionRelease> {
  const drawn: ExtensionRelease['images'] = {}
  for (const [name, { file, dark }] of Object.entries(images)) {
    const refs = release.manifest.images![name]!
    drawn[name] = { file: await drawImage(file.data, refs.file.path), ...(dark ? { dark: await drawImage(dark.data, refs.dark!.path) } : {}) }
  }
  return { ...release, images: drawn, ...(iconFile ? { icon: await drawIcon(iconFile, release.manifest.iconFile!.path) } : {}) }
}

/** Where a stored release's icon is served, named by its file's digest. */
export const extensionIconUrl = ({ iconFile, repository, version }: Pick<V1ExtensionManifest, 'iconFile' | 'repository' | 'version'>) =>
  iconFile ? `/api/v1/extensions/icon?${new URLSearchParams({ repository, version, digest: iconFile.sha256 })}` : null

/** The icons last drawn for releases that aren't installed. Loads one at a time, so a page of them can't flood GitHub. */
export function createIconCache(maximum = 128) {
  const icons = new Map<string, Buffer>()
  let last: Promise<unknown> = Promise.resolve()
  return function get(key: string, load: () => Promise<Buffer>) {
    const next = last.then(async () => {
      const drawn = icons.get(key) ?? await load()
      icons.delete(key)
      icons.set(key, drawn)
      if (icons.size > maximum) icons.delete(icons.keys().next().value!)
      return drawn
    })
    last = next.catch(() => undefined)
    return next
  }
}

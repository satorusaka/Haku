import type { V1ExtensionManifest } from '@haku/contracts'
import type { validateExtensionRelease } from '@haku/extension-host/release'
import sharp from 'sharp'
import { V1Problem } from '../../problem.ts'

type Checked = Awaited<ReturnType<typeof validateExtensionRelease>>
/** A checked release with its icon as Studio gets it: a WebP the server drew, never the publisher's file (HAK-592). */
export type ExtensionRelease = Omit<Checked, 'iconFile'> & { icon?: Buffer }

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

export async function withDrawnIcon({ iconFile, ...release }: Checked): Promise<ExtensionRelease> {
  return iconFile ? { ...release, icon: await drawIcon(iconFile, release.manifest.iconFile!.path) } : release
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

// An extension's own images (doc 34, HAK-840). A snapshot tells a display where each image its widgets show is; the
// display then loads it at about the width it draws it, and keeps it for offline use.
import { extensionImageLimits, extensionImageWidths, imageNamesIn } from '@haku/contracts'
import type { V1ExtensionImages } from '@haku/contracts'
import type { Pool, PoolClient } from 'pg'
import sharp from 'sharp'

export const extensionImagePath = (digest: string) => `/api/v1/runtime/extension-images/${digest}`

type Row = { key: string; name: string; dark: boolean; digest: string; width: number; height: number; bytes: number }
/** An installed image: where it is, and how many bytes it is at its stored size. */
export type InstalledImage = { src: string; dark?: string; aspect: number; bytes: number }

/** The images of every active extension release, by full name (`<extension id>:<image>`). */
export async function readExtensionImages(db: Pool | PoolClient): Promise<Map<string, InstalledImage>> {
  const { rows } = await db.query<Row>(`
    SELECT extension.package_key AS key, image.name, image.dark, image.digest, image.width, image.height, octet_length(image.webp) AS bytes
    FROM haku_v1.extensions AS extension JOIN haku_v1.extension_release_images AS image
      ON image.extension_id = extension.id AND image.release_version = extension.active_version
    ORDER BY extension.package_key, image.name, image.dark
  `)
  const images = new Map<string, InstalledImage>()
  for (const row of rows) {
    const name = `${row.key}:${row.name}`
    const known = images.get(name)
    if (!row.dark) images.set(name, { ...known, src: extensionImagePath(row.digest), aspect: row.width / row.height, bytes: (known?.bytes ?? 0) + row.bytes })
    else if (known) images.set(name, { ...known, dark: extensionImagePath(row.digest), bytes: known.bytes + row.bytes })
  }
  return images
}

/**
 * The images these widget packages show, in name order, up to a display's share: past it, the rest are left out and
 * their widgets draw their fallback. A name no installed release has is left out too.
 */
export function viewImages(packages: unknown, installed: ReadonlyMap<string, InstalledImage>): V1ExtensionImages {
  const images: V1ExtensionImages = {}
  let bytes = 0
  for (const name of [...imageNamesIn(packages)].sort()) {
    const image = installed.get(name)
    if (!image || bytes + image.bytes > extensionImageLimits.displayBytes) continue
    bytes += image.bytes
    images[name] = { src: image.src, ...(image.dark ? { dark: image.dark } : {}), aspect: image.aspect }
  }
  return images
}

/** The stored WebP with this digest, if an installed release has it. */
export async function readImageFile(db: Pool | PoolClient, digest: string) {
  const { rows: [row] } = await db.query<{ webp: Buffer; width: number }>(`
    SELECT image.webp, image.width FROM haku_v1.extension_release_images AS image
    JOIN haku_v1.extensions AS extension ON extension.id = image.extension_id AND extension.active_version = image.release_version
    WHERE image.digest = $1 LIMIT 1
  `, [digest])
  return row
}

// Smaller copies, drawn on first request and kept: a few widths of a few images.
const drawn = new Map<string, Buffer>()
const drawnLimit = 128

/** The image at one of `extensionImageWidths`, never wider than Haku keeps it. */
export async function imageAtWidth(file: { webp: Buffer; width: number }, digest: string, width: number) {
  if (!(extensionImageWidths as readonly number[]).includes(width) || width >= file.width) return file.webp
  const key = `${digest}@${width}`
  let data = drawn.get(key)
  if (!data) {
    data = await sharp(file.webp).resize({ width }).webp({ quality: 90, alphaQuality: 100 }).toBuffer()
    drawn.set(key, data)
    if (drawn.size > drawnLimit) drawn.delete(drawn.keys().next().value!)
  }
  return data
}

import { randomUUID } from 'node:crypto'
import type { Pool, PoolClient } from 'pg'
import sharp from 'sharp'
import { v1ImageBlurSigma } from '@haku/contracts'
import { V1Problem } from '../../problem.ts'

// Uploaded background images (HAK-126, ADR-005). The original upload is never stored: the server decodes it, applies
// its orientation, removes metadata and keeps WebP renditions. A display asks for its screen size in device pixels and
// gets the smallest rendition that covers it once cropped to fill.

/** Rendition widths below the image's own; the largest rendition is the image's own width, up to 3840. */
export const renditionWidths = [640, 1280, 1920, 2560, 3840] as const
const largestRendition = 3840
/** High enough that skies and dimmed gradients don't band; smart subsampling keeps colour edges crisp. */
export const webpOptions = { quality: 90, smartSubsample: true, effort: 5 } as const
export const maximumUploadBytes = 20 * 1024 * 1024
export const householdImageCapBytes = 1024 * 1024 * 1024
export const unusedImageRetentionDays = 30
export const uploadTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'] as const
const decodableFormats = new Set(['jpeg', 'png', 'webp', 'heif'])

export type BackgroundImage = {
  id: string; label: string; width: number; height: number; bytes: number; uploadedAt: string; renditions: number[]
}

const imageColumns = `image.id, image.label, image.width, image.height, image.bytes::float8 AS bytes,
  to_char(image.uploaded_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "uploadedAt",
  ARRAY(SELECT width FROM haku_v1.background_image_renditions WHERE image_id = image.id ORDER BY width) AS renditions`

function rejected(message: string) {
  return new V1Problem(422, 'INVALID_IMAGE', 'Unprocessable Content', undefined, { issues: [{ path: '/body', code: 'INVALID_IMAGE', message }] })
}

/** Decodes an upload and makes the renditions, before any database work. */
export async function renderImage(input: Buffer) {
  let metadata
  try {
    metadata = await sharp(input, { limitInputPixels: 80_000_000, failOn: 'error' }).metadata()
  } catch {
    throw rejected('Upload a JPEG, PNG, WebP or AVIF image.')
  }
  if (!metadata.format || !decodableFormats.has(metadata.format) || !metadata.width || !metadata.height) {
    throw rejected('Upload a JPEG, PNG, WebP or AVIF image.')
  }
  // EXIF orientations 5 to 8 swap the axes.
  const turned = (metadata.orientation ?? 1) >= 5
  const width = turned ? metadata.height : metadata.width
  const height = turned ? metadata.width : metadata.height
  const top = Math.min(width, largestRendition)
  const targets = [...renditionWidths.filter(target => target < top), top]
  const renditions = []
  for (const target of targets) {
    const { data, info } = await sharp(input, { limitInputPixels: 80_000_000, failOn: 'error' })
      .rotate()
      .resize({ width: target, withoutEnlargement: true })
      .webp(webpOptions)
      .toBuffer({ resolveWithObject: true })
    renditions.push({ width: info.width, height: info.height, data })
  }
  return { width, height, renditions, bytes: renditions.reduce((sum, item) => sum + item.data.length, 0) }
}

export async function storeImage(db: PoolClient, accountId: string, label: string, image: Awaited<ReturnType<typeof renderImage>>) {
  // Serialize uploads so two at once can't both pass the cap.
  await db.query('LOCK TABLE haku_v1.background_images IN SHARE ROW EXCLUSIVE MODE')
  const { rows: [usage] } = await db.query<{ used: string }>('SELECT COALESCE(sum(bytes), 0)::text AS used FROM haku_v1.background_images')
  if (Number(usage.used) + image.bytes > householdImageCapBytes) {
    throw new V1Problem(409, 'IMAGE_STORAGE_FULL', 'Conflict')
  }
  const id = randomUUID()
  await db.query(
    'INSERT INTO haku_v1.background_images (id, label, width, height, bytes, uploaded_by) VALUES ($1, $2, $3, $4, $5, $6)',
    [id, label, image.width, image.height, image.bytes, accountId],
  )
  for (const rendition of image.renditions) {
    await db.query('INSERT INTO haku_v1.background_image_renditions (image_id, width, height, data) VALUES ($1, $2, $3, $4)',
      [id, rendition.width, rendition.height, rendition.data])
  }
  return readImage(db, id)
}

export async function readImage(db: Pick<PoolClient, 'query'>, id: string) {
  const { rows: [image] } = await db.query<BackgroundImage>(`SELECT ${imageColumns} FROM haku_v1.background_images AS image WHERE id = $1`, [id])
  if (!image) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
  return image
}

export async function listImages(db: Pick<PoolClient, 'query'>, after: string | null, limit: number) {
  const { rows } = await db.query<BackgroundImage>(`
    SELECT ${imageColumns} FROM haku_v1.background_images AS image
    WHERE $1::uuid IS NULL OR (image.uploaded_at, image.id) < (SELECT uploaded_at, id FROM haku_v1.background_images WHERE id = $1)
    ORDER BY image.uploaded_at DESC, image.id DESC LIMIT $2
  `, [after, limit])
  return rows
}

export async function imageUsage(db: Pick<PoolClient, 'query'>) {
  const { rows: [usage] } = await db.query<{ used: string; count: number }>(
    'SELECT COALESCE(sum(bytes), 0)::text AS used, count(*)::int AS count FROM haku_v1.background_images',
  )
  return { usedBytes: Number(usage.used), capBytes: householdImageCapBytes, count: usage.count }
}

/**
 * The smallest rendition at least `width` × `height`, so it covers a screen of that size once cropped to fill, or the
 * largest when none does. A display asks for its screen size without knowing which renditions exist.
 */
export async function readRendition(db: Pick<PoolClient, 'query'>, id: string, width: number, height: number) {
  const { rows: [rendition] } = await db.query<{ data: Buffer }>(`
    SELECT data FROM haku_v1.background_image_renditions WHERE image_id = $1
    ORDER BY (width >= $2 AND height >= $3) DESC, CASE WHEN width >= $2 AND height >= $3 THEN width ELSE -width END
    LIMIT 1`, [id, width, height],
  )
  if (!rendition) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
  return rendition.data
}

/**
 * A blurred image keeps no detail finer than its blur, so it is made at a size where the blur spans `blurredSigma`
 * pixels: the display scales it up smoothly, and it costs a fraction of the decode and memory of a sharp rendition.
 */
const blurredSigma = 8
const blurredMinimumWidth = 64
/**
 * Up to this width a blurred copy is lossless: the display scales a small copy up a lot, which shows lossy WebP's blocks as
 * streaks across smooth skies. A blurred image has little to encode, so it stays small.
 */
const blurredLosslessWidth = 800
/** Recently made blurred copies, so displays and Studio asking for the same one don't make it again. */
const blurredCache = new Map<string, Buffer>()
const blurredCacheSize = 48

/**
 * A rendition blurred for a background's `blur` (0 to 100), the same as Studio's CSS preview at any size: the blur is a
 * share of the image's width ({@link v1ImageBlurSigma}). Made on request from the stored rendition and not stored.
 */
export async function blurRendition(data: Buffer, blur: number) {
  if (blur <= 0) return data
  const { width } = await sharp(data).metadata()
  if (!width) return data
  const sigma = v1ImageBlurSigma(blur, width)
  const target = Math.min(width, Math.max(blurredMinimumWidth, Math.round(width * blurredSigma / sigma)))
  return sharp(data)
    .resize({ width: target })
    .blur(Math.max(0.3, sigma * target / width))
    .webp(target <= blurredLosslessWidth ? { lossless: true, effort: 4 } : webpOptions)
    .toBuffer()
}

/** The rendition for a screen, blurred when the background asks for it. */
export async function readBackground(db: Pick<PoolClient, 'query'>, id: string, width: number, height: number, blur: number) {
  if (blur <= 0) return readRendition(db, id, width, height)
  const key = `${id}/${width}x${height}/${blur}`
  const cached = blurredCache.get(key)
  if (cached) {
    blurredCache.delete(key)
    blurredCache.set(key, cached)
    return cached
  }
  const blurred = await blurRendition(await readRendition(db, id, width, height), blur)
  blurredCache.set(key, blurred)
  if (blurredCache.size > blurredCacheSize) blurredCache.delete(blurredCache.keys().next().value!)
  return blurred
}

const referencedBy = (column: string) =>
  `jsonb_path_exists(${column}, '$.**.imageId ? (@ == $id)', jsonb_build_object('id', image.id::text))`

const settingsBackground = `(settings.settings->'background'->>'imageId') = image.id::text`

/** Whether a display shows the image, on a page of its active revision or as its background, so its pairing may load it. */
export async function displayShowsImage(db: Pick<PoolClient, 'query'>, displayId: string, imageId: string) {
  const { rows: [row] } = await db.query<{ shown: boolean }>(`
    SELECT EXISTS (
      SELECT FROM haku_v1.background_images AS image
      JOIN haku_v1.displays AS display ON display.id = $1 AND NOT display.archived
      JOIN haku_v1.display_revisions AS revision ON revision.display_id = display.id AND revision.id = display.active_revision_id
      WHERE image.id = $2 AND ${referencedBy('revision.document')}
    ) OR EXISTS (
      SELECT FROM haku_v1.background_images AS image
      JOIN haku_v1.displays AS display ON display.id = $1 AND NOT display.archived
      JOIN haku_v1.display_settings AS settings ON settings.display_id = display.id
      WHERE image.id = $2 AND ${settingsBackground}
    ) AS shown
  `, [displayId, imageId])
  return row?.shown === true
}

/** Image IDs a configuration refers to that don't exist. */
export async function missingImages(db: Pick<PoolClient, 'query'>, imageIds: string[]) {
  if (!imageIds.length) return []
  const { rows } = await db.query<{ id: string }>(
    'SELECT wanted.id FROM unnest($1::uuid[]) AS wanted (id) WHERE NOT EXISTS (SELECT FROM haku_v1.background_images WHERE id = wanted.id)',
    [imageIds],
  )
  return rows.map(row => row.id)
}

/** Deleting is refused while any draft, active revision or display background shows the image. */
export async function deleteImage(db: PoolClient, id: string) {
  await readImage(db, id)
  const { rows: [use] } = await db.query<{ used: boolean }>(`
    SELECT EXISTS (SELECT FROM haku_v1.display_drafts AS draft, haku_v1.background_images AS image
        WHERE image.id = $1 AND ${referencedBy('draft.document')})
      OR EXISTS (SELECT FROM haku_v1.displays AS display
        JOIN haku_v1.display_revisions AS revision ON revision.display_id = display.id AND revision.id = display.active_revision_id
        JOIN haku_v1.background_images AS image ON image.id = $1
        WHERE NOT display.archived AND ${referencedBy('revision.document')})
      OR EXISTS (SELECT FROM haku_v1.display_settings AS settings
        JOIN haku_v1.displays AS display ON display.id = settings.display_id AND NOT display.archived
        JOIN haku_v1.background_images AS image ON image.id = $1
        WHERE ${settingsBackground}) AS used
  `, [id])
  if (use?.used) throw new V1Problem(409, 'IMAGE_IN_USE', 'Conflict')
  await db.query('DELETE FROM haku_v1.background_images WHERE id = $1', [id])
  for (const key of blurredCache.keys()) if (key.startsWith(`${id}/`)) blurredCache.delete(key)
}

/**
 * Removes images uploaded more than 30 days ago that no draft, retained revision or display background shows. A small batch each run,
 * from the maintenance loop.
 */
export async function pruneUnusedImages(pool: Pick<Pool, 'query'>) {
  await pool.query(`
    DELETE FROM haku_v1.background_images WHERE id IN (
      SELECT image.id FROM haku_v1.background_images AS image
      WHERE image.uploaded_at < statement_timestamp() - make_interval(days => $1)
        AND NOT EXISTS (SELECT FROM haku_v1.display_drafts AS draft WHERE ${referencedBy('draft.document')})
        AND NOT EXISTS (SELECT FROM haku_v1.display_revisions AS revision WHERE ${referencedBy('revision.document')})
        AND NOT EXISTS (SELECT FROM haku_v1.display_settings AS settings WHERE ${settingsBackground})
      ORDER BY image.uploaded_at LIMIT 20
    )
  `, [unusedImageRetentionDays])
}

/** The image IDs a configuration's pages show. */
export function configurationImages(configuration: { pages: { background: unknown }[] }) {
  const ids = new Set<string>()
  for (const background of configuration.pages.map(page => page.background)) {
    if (background && typeof background === 'object' && 'type' in background && background.type === 'image' && 'imageId' in background) {
      ids.add(String(background.imageId))
    }
  }
  return [...ids]
}

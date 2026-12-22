import { createHash, randomUUID } from 'node:crypto'
import { photoSelectionSchema, v1BackgroundSchema } from '@haku/contracts'
import type { DisplayPhotos, PhotoPick, PhotoPlaylist, PhotoSelection, PlaylistPhoto, SourcePhoto, V1Background, V1ExtensionManifest } from '@haku/contracts'
import type { Pool, PoolClient } from 'pg'
import type { ResolvedPhotos } from '@haku/extension-host/photos'
import { V1Problem } from '../../problem.ts'
import { offersPhotosSql } from '../integrations/providers.ts'

// The photo lists behind Photos backgrounds (HAK-543) and Photos widgets (HAK-548). What a display shows decides which lists exist: saving display
// settings or publishing pages records them in the same transaction, and a list nobody shows goes at once.

type Db = Pick<PoolClient, 'query'>
type PhotosBackground = Extract<V1Background, { type: 'photos' }>

const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest()

/** An id a photo keeps for as long as its connection has it at this size, so displays and the cache can hold on to it. */
function photoId(integrationId: string, { id, width, height }: SourcePhoto) {
  const bytes = hash([integrationId, id, width, height]).subarray(0, 16)
  bytes[6] = (bytes[6]! & 0x0f) | 0x80
  bytes[8] = (bytes[8]! & 0x3f) | 0x80
  return bytes.toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5')
}

/** A selection's picks as the extension gets them, in one order, so equal selections share a list. */
function picksOf({ source }: Pick<PhotoSelection, 'source'>): PhotoPick[] {
  return source.picks.map(({ kind, id }) => id === undefined ? { kind } : { kind, id })
    .sort((a, b) => JSON.stringify(a) < JSON.stringify(b) ? -1 : 1)
}

/** The photos a background shows, if it shows any. */
export const backgroundPhotos = (background: V1Background | null) => background?.type === 'photos' ? background : undefined

/** The photos each widget shows, with the setting that chose them. A widget has one photos setting at most. */
export function widgetPhotos(widgets: readonly { id: string; settings: Record<string, unknown> }[]) {
  return widgets.flatMap(({ id, settings }, index) => Object.entries(settings).flatMap(([key, value]) => {
    const { data } = photoSelectionSchema.safeParse(value)
    return data ? [{ widgetId: id, index, key, photos: data }] : []
  }).slice(0, 1))
}

/** What stops photos from being listed: their connection is gone, or doesn't offer what is picked. */
export async function photoSourceIssue(db: Db, photos: Pick<PhotoSelection, 'source'> | undefined, path: string) {
  if (!photos) return undefined
  const { rows: [source] } = await db.query<{ picks: string[] }>(`
    SELECT release.manifest #> '{runtime,photos,picks}' AS picks ${photoSourcesSql} AND integration.id = $1
  `, [photos.source.integrationId])
  if (!source) return { path: path + '/source', code: 'PHOTO_SOURCE_MISSING', message: 'Choose a connection that offers photos.' }
  if (photos.source.picks.some(({ kind }) => !source.picks.includes(kind))) {
    return { path: path + '/source/picks', code: 'PHOTO_PICK_UNKNOWN', message: 'Choose something the connection still offers.' }
  }
  return undefined
}

/** Connections that offer photos, as `integration`, with their extension's active `release`. */
export const photoSourcesSql = `
  FROM haku_v1.integrations AS integration
  JOIN haku_v1.extensions AS extension ON extension.id = integration.extension_id
  JOIN haku_v1.extension_releases AS release ON release.extension_id = extension.id AND release.version = extension.active_version
  WHERE integration.retired_at IS NULL AND ${offersPhotosSql} AND release.manifest #> '{runtime,photos}' IS NOT NULL`

/**
 * Records the lists behind what a display shows now. Call it in the transaction that changes its settings, its active
 * revision or whether it is archived. New lists fill in soon after, once the connection answers.
 */
export async function recordDisplayPhotos(db: Db, displayId: string) {
  const { rows } = await db.query<{ pageId: string | null; background: unknown }>(`
    SELECT NULL::uuid AS "pageId", settings.settings -> 'background' AS background
    FROM haku_v1.display_settings AS settings JOIN haku_v1.displays AS display ON display.id = settings.display_id AND NOT display.archived
    WHERE display.id = $1 AND settings.settings #>> '{background,type}' = 'photos'
    UNION ALL
    SELECT (page ->> 'id')::uuid, page -> 'background'
    FROM haku_v1.displays AS display
    JOIN haku_v1.display_revisions AS revision ON revision.display_id = display.id AND revision.id = display.active_revision_id
    CROSS JOIN LATERAL jsonb_array_elements(revision.document -> 'pages') AS page
    WHERE display.id = $1 AND NOT display.archived AND page #>> '{background,type}' = 'photos'
  `, [displayId])
  const { rows: widgets } = await db.query<{ id: string; settings: Record<string, unknown> }>(`
    SELECT widget ->> 'id' AS id, widget -> 'settings' AS settings
    FROM haku_v1.displays AS display
    JOIN haku_v1.display_revisions AS revision ON revision.display_id = display.id AND revision.id = display.active_revision_id
    CROSS JOIN LATERAL jsonb_path_query(revision.document, '$.pages[*].widgets[*] ? (exists(@.settings.*.source.integrationId))') AS widget
    WHERE display.id = $1 AND NOT display.archived
  `, [displayId])
  const shown = [
    ...rows.map(({ pageId, background }) => ({ pageId, widgetId: null, source: (v1BackgroundSchema.parse(background) as PhotosBackground).source })),
    ...widgetPhotos(widgets).map(({ widgetId, photos }) => ({ pageId: null, widgetId, source: photos.source })),
  ]
  const { rowCount: had } = await db.query('SELECT FROM haku_v1.display_photo_playlists WHERE display_id = $1 LIMIT 1', [displayId])
  if (!shown.length && !had) return
  // One change at a time, so a list isn't dropped while another display starts showing it.
  await db.query('SELECT pg_advisory_xact_lock(68426717::bigint)')
  await db.query('DELETE FROM haku_v1.display_photo_playlists WHERE display_id = $1', [displayId])
  for (const { pageId, widgetId, source } of shown) {
    const picks = picksOf({ source })
    const { rows: [playlist] } = await db.query<{ id: string }>(`
      INSERT INTO haku_v1.photo_playlists (id, integration_id, digest, picks, live) VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT (integration_id, digest) DO UPDATE SET digest = EXCLUDED.digest RETURNING id
    `, [randomUUID(), source.integrationId, hash(picks).toString('hex'), JSON.stringify(picks), source.show === 'collections'])
    await db.query('INSERT INTO haku_v1.display_photo_playlists (display_id, page_id, widget_id, playlist_id) VALUES ($1, $2, $3, $4)',
      [displayId, pageId, widgetId, playlist!.id])
  }
  const { rows: dropped } = await db.query<{ integrationId: string }>(`
    DELETE FROM haku_v1.photo_playlists AS playlist
    WHERE NOT EXISTS (SELECT FROM haku_v1.display_photo_playlists WHERE playlist_id = playlist.id) RETURNING integration_id AS "integrationId"
  `)
  if (dropped.length) await dropUnlistedPhotos(db, dropped.map(row => row.integrationId))
}

async function dropUnlistedPhotos(db: Db, integrationIds: string[]) {
  await db.query(`
    DELETE FROM haku_v1.photos AS photo WHERE integration_id = ANY($1::uuid[])
      AND NOT EXISTS (SELECT FROM haku_v1.photo_playlist_photos WHERE photo_id = photo.id)
  `, [integrationIds])
}

/** Changes with the lists themselves and with what shows them. Undefined when nothing does. */
const versionSql = `md5(string_agg(COALESCE(shown.page_id::text, '') || COALESCE('w' || shown.widget_id, '') || playlist.id || ':' || playlist.version, ','
  ORDER BY shown.page_id NULLS FIRST, shown.widget_id NULLS FIRST))`
const shownSql = `FROM haku_v1.display_photo_playlists AS shown JOIN haku_v1.photo_playlists AS playlist ON playlist.id = shown.playlist_id WHERE shown.display_id = $1`

const listedSql = `'playlistId', playlist.id, 'version', playlist.version,
  'count', (SELECT count(*) FROM haku_v1.photo_playlist_photos WHERE playlist_id = playlist.id)`

/** Cheap enough for every display refresh. */
export async function readDisplayPhotosVersion(db: Db, displayId: string) {
  const { rows: [row] } = await db.query<{ version: string | null }>(`SELECT ${versionSql} AS version ${shownSql}`, [displayId])
  return row?.version ?? undefined
}

export async function readDisplayPhotos(db: Db, displayId: string): Promise<DisplayPhotos | undefined> {
  const { rows: [row] } = await db.query<DisplayPhotos | { version: null }>(`
    SELECT ${versionSql} AS version,
      COALESCE(json_agg(json_build_object('pageId', shown.page_id, ${listedSql}) ORDER BY shown.page_id NULLS FIRST) FILTER (WHERE shown.widget_id IS NULL), '[]') AS backgrounds,
      COALESCE(json_agg(json_build_object('widgetId', shown.widget_id, ${listedSql}) ORDER BY shown.widget_id) FILTER (WHERE shown.widget_id IS NOT NULL), '[]') AS widgets
    ${shownSql}
  `, [displayId])
  return row?.version ? row : undefined
}

/**
 * One of a display's lists, in the order it plays. A shuffle is the display's own, or its widget's, and holds still: a photo that joins
 * takes a place without moving the rest. Photos without a date come last.
 */
export async function readDisplayPlaylist(db: Db, displayId: string, playlistId: string, order: PhotoSelection['order'], widgetId = ''): Promise<PhotoPlaylist> {
  const { rows: [playlist] } = await db.query<{ version: number }>(
    `SELECT playlist.version ${shownSql} AND playlist.id = $2 LIMIT 1`, [displayId, playlistId])
  if (!playlist) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
  const { rows } = await db.query<{ id: string; width: number; height: number; details: Omit<PlaylistPhoto, 'id' | 'width' | 'height'> }>(`
    SELECT photo.id, photo.width, photo.height, item.details
    FROM haku_v1.photo_playlist_photos AS item JOIN haku_v1.photos AS photo ON photo.id = item.photo_id
    WHERE item.playlist_id = $1 ORDER BY md5($2::text || photo.id::text)
  `, [playlistId, displayId + widgetId])
  const photos = rows.map(({ details, ...photo }) => ({ ...photo, ...details }))
  if (order !== 'shuffle') {
    const at = (photo: PlaylistPhoto) => photo.takenAt ? Date.parse(photo.takenAt) : undefined
    const direction = order === 'newest' ? -1 : 1
    photos.sort((a, b) => {
      const [first, second] = [at(a), at(b)]
      if (first === undefined || second === undefined) return Number(first === undefined) - Number(second === undefined)
      return (first - second) * direction
    })
  }
  return { id: playlistId, version: playlist.version, photos }
}

export type StoredPhoto = { id: string; integrationId: string; width: number; height: number; image: SourcePhoto['image'] }

/** A photo in one of the display's own lists; a paired display can load no other. */
export async function readDisplayPhoto(db: Db, displayId: string, photoId: string) {
  const { rows: [photo] } = await db.query<StoredPhoto>(`
    SELECT photo.id, photo.integration_id AS "integrationId", photo.width, photo.height, photo.image FROM haku_v1.photos AS photo
    WHERE photo.id = $2 AND EXISTS (
      SELECT FROM haku_v1.photo_playlist_photos AS item JOIN haku_v1.display_photo_playlists AS shown ON shown.playlist_id = item.playlist_id
      WHERE item.photo_id = photo.id AND shown.display_id = $1)
  `, [displayId, photoId])
  if (!photo) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
  return photo
}

export type DuePlaylist = { id: string; integrationId: string; picks: PhotoPick[]; from: string }

/**
 * Lists to ask their connections for: new ones, collections last asked over an hour ago, and any whose connection has
 * new settings or a new release since, because its image references may have changed too.
 */
export async function duePlaylists(db: Pick<Pool, 'query'>) {
  const from = `integration.configuration_version || ':' || extension.active_version`
  const { rows } = await db.query<DuePlaylist>(`
    SELECT playlist.id, playlist.integration_id AS "integrationId", playlist.picks, ${from} AS "from"
    FROM haku_v1.photo_playlists AS playlist
    JOIN haku_v1.integrations AS integration ON integration.id = playlist.integration_id AND integration.status = 'ready' AND integration.enabled
    JOIN haku_v1.extensions AS extension ON extension.id = integration.extension_id
    WHERE playlist.next_check_at <= statement_timestamp() OR playlist.resolved_from IS DISTINCT FROM ${from}
    ORDER BY playlist.next_check_at, playlist.id
  `)
  return rows
}

/** Displays showing a list, to tell when it changes. */
async function displaysShowing(db: Db, playlistId: string) {
  const { rows } = await db.query<{ id: string }>('SELECT DISTINCT display_id AS id FROM haku_v1.display_photo_playlists WHERE playlist_id = $1', [playlistId])
  return rows.map(row => row.id)
}

/** Keeps what a connection answered. Returns the displays whose photos changed. */
export async function savePlaylist(db: Db, { id, integrationId, from }: DuePlaylist, { photos }: ResolvedPhotos) {
  await db.query('SELECT pg_advisory_xact_lock(68426717::bigint)')
  const { rows: [playlist] } = await db.query<{ fingerprint: string | null }>('SELECT fingerprint FROM haku_v1.photo_playlists WHERE id = $1 FOR UPDATE', [id])
  if (!playlist) return []
  const listed = photos.map(photo => {
    const { id: _, width, height, image, ...details } = photo
    return { id: photoId(integrationId, photo), width, height, image, details }
  })
  const fingerprint = hash(listed.map(({ image: _, ...shown }) => shown).sort((a, b) => a.id < b.id ? -1 : 1)).toString('hex')
  const changed = fingerprint !== playlist.fingerprint
  // References can change while the photos stay the same, such as a link that expires.
  await db.query(`
    INSERT INTO haku_v1.photos (id, integration_id, width, height, image)
    SELECT id, $1, width, height, image FROM jsonb_to_recordset($2::jsonb) AS photo (id uuid, width integer, height integer, image jsonb)
    ON CONFLICT (id) DO UPDATE SET image = EXCLUDED.image WHERE photos.image IS DISTINCT FROM EXCLUDED.image
  `, [integrationId, JSON.stringify(listed)])
  if (changed) {
    await db.query('DELETE FROM haku_v1.photo_playlist_photos WHERE playlist_id = $1', [id])
    await db.query(`
      INSERT INTO haku_v1.photo_playlist_photos (playlist_id, photo_id, details)
      SELECT $1, id, details FROM jsonb_to_recordset($2::jsonb) AS photo (id uuid, details jsonb)
    `, [id, JSON.stringify(listed)])
    await dropUnlistedPhotos(db, [integrationId])
  }
  await db.query(`
    UPDATE haku_v1.photo_playlists SET fingerprint = $2, resolved_from = $3, problem = NULL, version = version + $4,
      next_check_at = CASE WHEN live THEN statement_timestamp() + interval '1 hour' ELSE 'infinity' END
    WHERE id = $1
  `, [id, fingerprint, from, changed ? 1 : 0])
  return changed ? displaysShowing(db, id) : []
}

/** A connection that couldn't answer: the photos it gave before stay, and it is asked again in five minutes. */
export async function postponePlaylist(db: Db, { id, from }: DuePlaylist, problem: string) {
  await db.query(`
    UPDATE haku_v1.photo_playlists SET problem = $2, resolved_from = $3, next_check_at = statement_timestamp() + interval '5 minutes' WHERE id = $1
  `, [id, problem.slice(0, 500), from])
}

/** SQL for the displays that show photos from the connections in `ids`. */
export const displaysShowingPhotosSql = (ids: string) => `
  SELECT shown.display_id AS id FROM haku_v1.display_photo_playlists AS shown
  JOIN haku_v1.photo_playlists AS playlist ON playlist.id = shown.playlist_id WHERE playlist.integration_id = ANY(${ids})`

/** Displays showing something `manifest` no longer offers, which an update to it would leave without photos. */
export async function displaysLosingPhotos(db: Db, integrationIds: string[], manifest: V1ExtensionManifest | undefined) {
  if (!integrationIds.length) return []
  const { rows } = await db.query<{ id: string }>(`
    SELECT DISTINCT id FROM (${displaysShowingPhotosSql('$1::uuid[]')}
      AND EXISTS (SELECT FROM jsonb_array_elements(playlist.picks) AS pick WHERE NOT (pick ->> 'kind') = ANY($2::text[]))) AS losing ORDER BY id
  `, [integrationIds, manifest?.runtime?.photos?.picks ?? []])
  return rows.map(row => row.id)
}

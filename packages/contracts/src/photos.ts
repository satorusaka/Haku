import { z } from 'zod'

// Photo sources (HAK-542): what an extension that offers photos declares and answers. A Photos background and the Photos
// widget use the same source, and it never learns which one asks.

const text = (max: number) => z.string().trim().min(1).max(max).refine(value => !/[\p{Cc}\p{Cs}]/u.test(value))
/** A kind of pick, in the extension's own words, such as `album` or `favourites`. `photo` is a single chosen photo. */
export const photoPickKindSchema = z.string().regex(/^[a-z][a-z0-9-]{0,31}$/)
export const chosenPhotoKind = 'photo'
/** One thing to show: a collection, or a single photo. `id` is the source's own, left out when a kind has only one. */
export const photoPickSchema = z.strictObject({ kind: photoPickKindSchema, id: text(300).optional() })
export type PhotoPick = z.infer<typeof photoPickSchema>

/** The manifest's `runtime.photos`: the kinds of pick `resolve` understands, and whether `search` finds photos by text. */
export const runtimePhotosSchema = z.strictObject({
  picks: z.array(photoPickKindSchema).min(1).max(16).refine(kinds => new Set(kinds).size === kinds.length, 'List each kind once.'),
  search: z.boolean().default(false),
})

const imageUrl = z.string().max(2000).refine(value => /^https?:$/.test(URL.parse(value)?.protocol ?? ''), 'Use an http or https URL.')
/** Where Haku fetches an image from, under the module's own network rules. Secret handles work in the URL and headers. */
export const photoImageSchema = z.union([
  imageUrl,
  z.strictObject({ url: imageUrl, headers: z.record(z.string().max(64), z.string().max(500)).refine(headers => Object.keys(headers).length <= 8, 'At most 8 headers.').optional() }),
])
export type PhotoImage = z.infer<typeof photoImageSchema>

const pixels = z.int().min(1).max(100_000)
/** When a photo was taken. Without an offset it is the clock where it was taken. */
const takenAt = z.iso.datetime({ offset: true, local: true })
/** A photo as `resolve` gives it. Its size is as shown, after any rotation the file asks for. */
export const sourcePhotoSchema = z.object({
  id: text(300), width: pixels, height: pixels, image: photoImageSchema,
  /** The point to keep in view when the photo is cropped, from 0 to 1 on each axis. The centre when left out. */
  focus: z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) }).optional(),
  takenAt: takenAt.optional(),
  place: text(200).optional(), album: text(200).optional(), people: z.array(text(120)).max(20).optional(),
})
export type SourcePhoto = z.infer<typeof sourcePhotoSchema>

const path = text(500)
/** A collection the Owner can pick. With a `path`, its photos can be looked at first. */
export const photoCollectionSchema = photoPickSchema.extend({
  label: text(120), detail: text(120).optional(), count: z.int().nonnegative().optional(), thumbnail: photoImageSchema.optional(),
  path: path.optional(), group: text(40).optional(),
})
export type PhotoCollection = z.infer<typeof photoCollectionSchema>
/** A photo in the picker, small enough to show in a grid. */
export const photoThumbnailSchema = z.object({ id: text(300), image: photoImageSchema, label: text(200).optional(), width: pixels.optional(), height: pixels.optional(), takenAt: takenAt.optional() })
export type PhotoThumbnail = z.infer<typeof photoThumbnailSchema>

/** The most collections and photos in one answer to `browse` or `search`. */
export const photoPageMax = 200
/** The most photos one selection resolves to, however many its collections hold. */
export const resolvedPhotosMax = 5000
export const photoCursorSchema = z.string().min(1).max(1000)
export const photoPathSchema = path

/** A pick as Haku keeps it. The label lets Studio name a collection without asking the extension. */
export const labelledPickSchema = photoPickSchema.extend({ label: text(120).optional() })
export type LabelledPick = z.infer<typeof labelledPickSchema>
/** The most photos the Owner can choose one by one. */
export const chosenPhotosMax = 500
/**
 * What to show and how to play it: one selection, shared by the Photos background and the Photos widget (HAK-543).
 * Collections are live and combine; chosen photos stay as chosen.
 */
export const photoSelectionSchema = z.strictObject({
  source: z.strictObject({
    integrationId: z.uuid(),
    show: z.enum(['collections', 'photos']),
    picks: z.array(labelledPickSchema).min(1).max(chosenPhotosMax),
  }).superRefine(({ show, picks }, issues) => {
    const seen = new Set<string>()
    for (const [index, { kind, id, label }] of picks.entries()) {
      const fail = (message: string) => issues.addIssue({ code: 'custom', path: ['picks', index], message })
      if ((kind === chosenPhotoKind) !== (show === 'photos')) fail('Show collections or chosen photos, not both.')
      if (show === 'photos' ? !id : !label) fail(show === 'photos' ? 'A chosen photo needs its id.' : 'A collection needs a label.')
      const key = JSON.stringify([kind, id])
      if (seen.has(key)) fail('Pick each once.')
      seen.add(key)
    }
  }),
  order: z.enum(['shuffle', 'newest', 'oldest']).default('shuffle'),
  /** Seconds between photos: 30 seconds to a day. */
  interval: z.int().min(30).max(86_400).default(300),
  /** `match` prefers photos shaped like the screen or tile, and falls back to the rest when none are. */
  orientation: z.enum(['match', 'any']).default('match'),
})
export type PhotoSelection = z.infer<typeof photoSelectionSchema>

/** A photo as a display gets it, in the order its background plays. */
export const playlistPhotoSchema = sourcePhotoSchema.omit({ image: true }).extend({ id: z.uuid() })
export type PlaylistPhoto = z.infer<typeof playlistPhotoSchema>
export const photoPlaylistSchema = z.strictObject({
  id: z.uuid(), version: z.int().nonnegative(), photos: z.array(playlistPhotoSchema).max(resolvedPhotosMax),
})
export type PhotoPlaylist = z.infer<typeof photoPlaylistSchema>
const listed = { playlistId: z.uuid(), version: z.int().nonnegative(), count: z.int().nonnegative() }
/** The photo lists behind a display's backgrounds, its own (`pageId` null) and its published pages', and behind its Photos widgets. */
export const displayPhotosSchema = z.strictObject({
  version: z.string().max(64),
  backgrounds: z.array(z.strictObject({ pageId: z.uuid().nullable(), ...listed })),
  widgets: z.array(z.strictObject({ widgetId: z.uuid(), ...listed })),
})
export type DisplayPhotos = z.infer<typeof displayPhotosSchema>

/** A connection the pickers can browse, for anyone who can edit a display. */
export const photoSourceSchema = z.strictObject({
  integrationId: z.uuid(), name: z.string(), title: z.string(), icon: z.string().nullable(), ready: z.boolean(),
  picks: z.array(photoPickKindSchema), search: z.boolean(),
})
export type PhotoSource = z.infer<typeof photoSourceSchema>
export const photoSourceListSchema = z.strictObject({ items: z.array(photoSourceSchema) })
/** What browsing or searching a source gives Studio. Thumbnails are Haku's own paths, never the source's. */
export const photoPageSchema = z.strictObject({
  collections: z.array(photoCollectionSchema.omit({ thumbnail: true }).extend({ thumbnail: z.string().optional() })),
  photos: z.array(photoThumbnailSchema.omit({ image: true }).extend({ thumbnail: z.string() })),
  next: photoCursorSchema.nullable(),
})
export type PhotoPageView = z.infer<typeof photoPageSchema>
/** Picks Studio is looking at, saved or not. */
export const photoPreviewRequestSchema = z.strictObject({ picks: z.array(labelledPickSchema).min(1).max(chosenPhotosMax) })
/** A few of the photos the picks would show, of either shape, and the picks the source no longer has. Images are Haku's own paths. */
export const photoPreviewSchema = z.strictObject({
  photos: z.array(sourcePhotoSchema.pick({ width: true, height: true, focus: true, takenAt: true, place: true, album: true }).extend({ image: z.string() })),
  missing: z.array(photoPickSchema),
  /** The first of the chosen photos, by the source's own ids. Empty for collections. */
  chosen: z.array(photoThumbnailSchema.pick({ id: true }).extend({ thumbnail: z.string() })),
})
export type PhotoPreview = z.infer<typeof photoPreviewSchema>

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
/** A photo as `resolve` gives it. Its size is as shown, after any rotation the file asks for. */
export const sourcePhotoSchema = z.object({
  id: text(300), width: pixels, height: pixels, image: photoImageSchema,
  /** The point to keep in view when the photo is cropped, from 0 to 1 on each axis. The centre when left out. */
  focus: z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) }).optional(),
  takenAt: z.iso.datetime({ offset: true, local: true }).optional(),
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
export const photoThumbnailSchema = z.object({ id: text(300), image: photoImageSchema, label: text(200).optional(), width: pixels.optional(), height: pixels.optional() })
export type PhotoThumbnail = z.infer<typeof photoThumbnailSchema>

/** The most collections and photos in one answer to `browse` or `search`. */
export const photoPageMax = 200
/** The most photos one selection resolves to, however many its collections hold. */
export const resolvedPhotosMax = 5000
export const photoCursorSchema = z.string().min(1).max(1000)
export const photoPathSchema = path

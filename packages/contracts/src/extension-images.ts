// Pictures an extension ships for its own widgets (doc 34, HAK-840), such as a logo in its own colours. Unlike icons,
// which any widget may use and the widget colours, an image keeps its colours and only the extension's own widgets may
// show it. A widget names one as `<extension id>:<image>`, like an icon.
import { z } from 'zod'
import { extensionIconParts, isExtensionIconName, localIconNamePattern } from './icons.ts'
import type { ExtensionIconName } from './icons.ts'

export const extensionImageLimits = {
  /** Bytes of one file in the release. */
  fileBytes: 1024 * 1024,
  /** The longest side of a file in the release, in pixels. */
  pixels: 2048,
  /** Images in one release. */
  images: 64,
  /** Bytes of all of a release's image files together. */
  releaseBytes: 8 * 1024 * 1024,
  /** The longest side the server keeps, in pixels: a whole 4 × 4 tile on a large screen. */
  storedPixels: 1024,
  /** Bytes of the images one display gets, at their stored size. Past it, widgets draw their fallback instead. */
  displayBytes: 2 * 1024 * 1024,
} as const

/** The widths the server draws an image at. A display asks for the smallest one at least as wide as it draws it. */
export const extensionImageWidths = [64, 128, 256, 512, 1024] as const

export type ExtensionImageName = ExtensionIconName
export const isExtensionImageName = (name: unknown): name is ExtensionImageName => isExtensionIconName(name)
export const localImageNamePattern = localIconNamePattern
export function extensionImageParts(name: string) {
  const parts = extensionIconParts(name)
  return parts && { extension: parts.extension, image: parts.icon }
}
export const extensionImageNameSchema = z.string().refine(isExtensionImageName, 'Name an image as <extension id>:<image>.')

/** The image names a widget shows: every image node whose source is a name, not a report's picture. */
export function imageNamesIn(value: unknown, found = new Set<ExtensionImageName>()): Set<ExtensionImageName> {
  if (Array.isArray(value)) for (const item of value) imageNamesIn(item, found)
  else if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    if (record.type === 'image' && isExtensionImageName(record.source)) found.add(record.source)
    for (const item of Object.values(record)) imageNamesIn(item, found)
  }
  return found
}

/** An image in a display's snapshot: where to load it, and its dark version when it has one. */
export const v1ExtensionImageSchema = z.strictObject({
  /** The path of the image, without a width. The display adds `w` from `extensionImageWidths`. */
  src: z.string().startsWith('/api/v1/runtime/extension-images/'),
  dark: z.string().startsWith('/api/v1/runtime/extension-images/').optional(),
  /** Width over height. */
  aspect: z.number().positive(),
})
export type V1ExtensionImage = z.infer<typeof v1ExtensionImageSchema>
export const v1ExtensionImagesSchema = z.record(extensionImageNameSchema, v1ExtensionImageSchema)
  .refine(images => Object.keys(images).length <= 256, 'At most 256 images.')
export type V1ExtensionImages = z.infer<typeof v1ExtensionImagesSchema>


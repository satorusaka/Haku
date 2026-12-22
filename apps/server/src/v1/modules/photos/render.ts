import sharp from 'sharp'
import { renditionWidths, webpOptions } from '../backgrounds/images.ts'

type Size = { width: number; height: number }

/** Studio's picker shows photos in a grid; this covers a tile on a 2x screen. */
export const thumbnailSize = 480
/** How wide a photo is on Studio's canvas and in the background settings. */
export const previewWidth = 1280

/** The smallest step that covers `screen` once the photo is cropped to fill it, as for uploaded images. */
export function photoWidth(photo: Size, screen: Size) {
  const needed = Math.min(photo.width, Math.max(screen.width, screen.height * photo.width / photo.height))
  return renditionWidths.find(width => width >= needed) ?? renditionWidths.at(-1)!
}

async function made(input: Buffer, size: { width: number; height?: number }) {
  try {
    return await sharp(input, { limitInputPixels: 80_000_000, failOn: 'error' })
      .rotate().resize({ ...size, fit: 'inside', withoutEnlargement: true }).webp(webpOptions).toBuffer()
  } catch {
    return undefined
  }
}

/** A photo at `width`, upright and without its metadata; undefined when it isn't an image Haku can read. */
export const renderPhoto = (input: Buffer, width: number) => made(input, { width })
export const renderThumbnail = (input: Buffer) => made(input, { width: thumbnailSize, height: thumbnailSize })

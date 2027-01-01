// Reads an extension's folder of images for its own widgets (doc 34, HAK-840). PNG and WebP files go in as they are;
// an SVG is drawn into a PNG here, so Haku never stores or sends SVG markup.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { extensionImageLimits, localImageNamePattern } from '@haku/contracts'

export type ImageFile = { bytes: Buffer; extension: 'png' | 'webp' }
export type ImageFolder = Record<string, { file: ImageFile; dark?: ImageFile }>

const kinds = ['png', 'webp', 'svg'] as const
const pattern = /^(.+?)(\.dark)?\.(png|webp|svg)$/

export class ImageFolderProblem extends Error {
  readonly problems: string[]
  constructor(problems: string[]) {
    super(problems.join('\n'))
    this.problems = problems
  }
}

/** An SVG drawn into a PNG whose longest side is the most Haku keeps. */
async function drawSvg(svg: Buffer): Promise<Buffer> {
  const { default: sharp } = await import('sharp')
  const { width = 0, height = 0 } = await sharp(svg).metadata()
  if (!width || !height) throw new Error('give the SVG a width and height, or a viewBox.')
  const side = extensionImageLimits.storedPixels
  const density = Math.min(72 * side / Math.max(width, height), 2400)
  return sharp(svg, { density }).resize(side, side, { fit: 'inside' }).png().toBuffer()
}

/**
 * Reads a folder of images: `<name>.png`, `.webp` or `.svg` for each, and `<name>.dark.<kind>` for dark screens when it
 * has one. Throws every problem at once, a line each.
 */
export async function readImageFolder(root: string, folder: string): Promise<ImageFolder> {
  const at = resolve(root, folder)
  if (!existsSync(at) || !statSync(at).isDirectory()) throw new ImageFolderProblem([`images: there is no folder ${folder}.`])
  const problems: string[] = []
  const found = new Map<string, { file?: string; dark?: string }>()
  for (const file of readdirSync(at).sort()) {
    const match = pattern.exec(file)
    if (!match) continue
    const [, name, dark] = match as unknown as [string, string, string | undefined]
    if (!localImageNamePattern.test(name)) { problems.push(`${folder}/${file}: name images in lower case with digits and underscores, such as operator_logo.png.`); continue }
    const entry = found.get(name) ?? {}
    const slot = dark ? 'dark' : 'file'
    if (entry[slot]) { problems.push(`${folder}/${file}: ${name} already has ${entry[slot]}. Keep one.`); continue }
    entry[slot] = file
    found.set(name, entry)
  }
  const images: ImageFolder = {}
  const read = async (file: string): Promise<ImageFile | undefined> => {
    const bytes = readFileSync(join(at, file))
    try {
      const kind = file.slice(file.lastIndexOf('.') + 1) as typeof kinds[number]
      const drawn = kind === 'svg' ? { bytes: await drawSvg(bytes), extension: 'png' as const } : { bytes, extension: kind }
      if (drawn.bytes.length > extensionImageLimits.fileBytes) throw new Error(`keep it under ${extensionImageLimits.fileBytes / 1024 / 1024} MB.`)
      const { default: sharp } = await import('sharp')
      const { width = 0, height = 0, format } = await sharp(drawn.bytes).metadata()
      if (format !== drawn.extension) throw new Error(`this isn't a ${drawn.extension.toUpperCase()} file.`)
      const { pixels } = extensionImageLimits
      if (width > pixels || height > pixels) throw new Error(`keep it to ${pixels} pixels a side; Haku keeps ${extensionImageLimits.storedPixels}.`)
      return drawn
    } catch (error) {
      problems.push(`${folder}/${file}: ${(error as Error).message}`)
      return undefined
    }
  }
  for (const [name, { file, dark }] of found) {
    if (!file) { problems.push(`${folder}/${dark}: there is no ${name}.png, .webp or .svg for this dark version.`); continue }
    const light = await read(file)
    const night = dark ? await read(dark) : undefined
    if (light) images[name] = { file: light, ...(night ? { dark: night } : {}) }
  }
  if (!found.size) problems.push(`images: ${folder} has no .png, .webp or .svg files.`)
  if (found.size > extensionImageLimits.images) problems.push(`images: keep to ${extensionImageLimits.images} images.`)
  if (problems.length) throw new ImageFolderProblem(problems)
  return images
}

/**
 * A built release's images as a display's snapshot names them, with their files by digest, for `haku preview`. The
 * preview serves each file as it is, at any width.
 */
export async function releaseImages(release: { manifest: { id: string; images?: Record<string, { file: { path: string; sha256: string }; dark?: { path: string; sha256: string } }> }; files: Map<string, Buffer> }) {
  const { default: sharp } = await import('sharp')
  const images: Record<string, { src: string; dark?: string; aspect: number }> = {}
  const files: Record<string, string> = {}
  for (const [name, { file, dark }] of Object.entries(release.manifest.images ?? {})) {
    const bytes = release.files.get(file.path)!
    const { width = 1, height = 1 } = await sharp(bytes).metadata()
    files[file.sha256] = bytes.toString('base64')
    if (dark) files[dark.sha256] = release.files.get(dark.path)!.toString('base64')
    images[`${release.manifest.id}:${name}`] = {
      src: `/api/v1/runtime/extension-images/${file.sha256}`, ...(dark ? { dark: `/api/v1/runtime/extension-images/${dark.sha256}` } : {}), aspect: width / height,
    }
  }
  return { images, files }
}

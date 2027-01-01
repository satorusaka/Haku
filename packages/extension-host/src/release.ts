// Checks an extension release: the manifest, its file digests, widgets, capabilities and module. The server runs this
// before it installs anything, and `haku-sdk` runs the same code for authors.
import { createHash } from 'node:crypto'
import { extensionImageLimits, extensionImageParts, imageNamesIn, extensionIconLimits, extensionIconMaxBytes, extensionIconParts, extensionIconPixels, extensionIconSetSchema, fieldIssues, iconNamesIn, hakuVersionSchema, v1ExtensionManifestSchema, v2CapabilityDefinitionSchema, v2CapabilityRegistry, v2StandardCapabilities } from '@haku/contracts'
import type { ExtensionIconSet, FieldIssue, V1ExtensionManifest, V2CapabilityDefinition } from '@haku/contracts'
import { developmentEnvelope, isWidget, parseManifest, standardRegistry } from '@haku/contracts/widgets'
import type { ComplicationManifest, WidgetDiagnostic, WidgetManifest, WidgetPackage } from '@haku/contracts/widgets'
import type { z } from 'zod'
import { hakuIsAtLeast } from './haku-version.ts'

/** Haku's own repository: the extensions that come with Haku are built there, and only it may name one `haku.<name>`. */
export const hakuRepository = 'satorusaka/haku'
export const manifestPath = 'haku-extension.json'
export const manifestMaxBytes = 32 * 1024
export const capabilityMaxBytes = 64 * 1024
/** The largest runtime module a release may ship (ADR-041). */
export const runtimeModuleMaxBytes = 1024 * 1024

type ReleaseErrorCode = 'INVALID_EXTENSION_MANIFEST' | 'INCOMPATIBLE_EXTENSION' | 'EXTENSION_SOURCE_MISMATCH'
  | 'EXTENSION_ARTIFACT_MISMATCH' | 'INVALID_EXTENSION_ARTIFACT' | 'INVALID_EXTENSION_CAPABILITY' | 'INVALID_EXTENSION_FILE'

/** The release file whose bytes didn't match the digest its manifest lists (K10). */
export type ArtifactMismatch = { path: string; expectedSha256: string; receivedSha256: string }

export class ExtensionReleaseError extends Error {
  readonly code: ReleaseErrorCode
  readonly artifact?: ArtifactMismatch
  /** What is wrong with a widget or capability file, with paths that start at the file's path in the release. */
  readonly issues?: FieldIssue[]
  /** The oldest Haku an incompatible release works on, when it says. */
  readonly needsHaku?: string

  constructor(code: ReleaseErrorCode, artifact?: ArtifactMismatch, issues?: FieldIssue[], needsHaku?: string) {
    super(code)
    this.code = code
    this.artifact = artifact
    this.issues = issues
    this.needsHaku = needsHaku
  }
}

/** Issues for one release file, bounded for the problem response. */
export function fileIssues(file: string, issues: FieldIssue[]) {
  return issues.slice(0, 100).map(issue => ({
    ...issue, path: ('/' + file + issue.path).slice(0, 512), message: issue.message.slice(0, 512),
  }))
}

function fileIssue(file: string, message: string, code = 'INVALID') {
  return fileIssues(file, [{ path: '', code, message }])
}

/** A diagnostic as a field issue, with its JSON pointer, code and remedy. */
export function diagnosticIssue(diagnostic: WidgetDiagnostic): FieldIssue {
  return { path: diagnostic.path, code: diagnostic.code, message: diagnostic.hint }
}

export function sha256(bytes: Uint8Array) {
  return createHash('sha256').update(bytes).digest('hex')
}

function json(bytes: Uint8Array) {
  try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as unknown }
  catch { return undefined }
}

const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

/** A PNG's width and height from its header, or undefined when the bytes aren't a PNG. */
function pngSize(bytes: Uint8Array) {
  const data = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (data.length < 24 || !data.subarray(0, 8).equals(pngSignature) || data.toString('latin1', 12, 16) !== 'IHDR') return undefined
  return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) }
}

/** Reads the icon file a manifest lists and checks its digest, type and size. Drawing it is left to the server. */
export async function readIconFile(ref: NonNullable<V1ExtensionManifest['iconFile']>, read: (path: string, maxBytes: number) => Promise<Uint8Array>) {
  const data = await read(ref.path, extensionIconMaxBytes)
  const received = sha256(data)
  if (received !== ref.sha256) {
    throw new ExtensionReleaseError('EXTENSION_ARTIFACT_MISMATCH', { path: ref.path, expectedSha256: ref.sha256, receivedSha256: received })
  }
  const size = pngSize(data)
  if (data.length > extensionIconMaxBytes || size?.width !== extensionIconPixels || size.height !== extensionIconPixels) {
    throw new ExtensionReleaseError('INVALID_EXTENSION_ARTIFACT', undefined,
      fileIssue(ref.path, `The icon must be a ${extensionIconPixels}×${extensionIconPixels} PNG of at most ${extensionIconMaxBytes / 1024} KB.`))
  }
  return data
}

/** The oldest Haku the manifest names, read before anything else in it, which may be too new to understand. */
function namedHaku(input: unknown) {
  const compatibility = input && typeof input === 'object' && 'compatibility' in input ? input.compatibility : undefined
  const parsed = hakuVersionSchema.safeParse(compatibility && typeof compatibility === 'object' && 'haku' in compatibility ? compatibility.haku : undefined)
  return parsed.success ? parsed.data : undefined
}

/** Only settings this Haku doesn't know are wrong. `connector` is one it retired (HAK-235), so that isn't a newer one. */
const onlyUnknown = (issues: z.core.$ZodIssue[]) => issues.every(issue => issue.code === 'unrecognized_keys' && !issue.keys.includes('connector'))

/** Removes the settings the issues name. What the release asks for with one is never granted. */
function withoutUnknown(input: unknown, issues: z.core.$ZodIssue[]) {
  const copy = structuredClone(input)
  for (const issue of issues) {
    if (issue.code !== 'unrecognized_keys') continue
    const holder = issue.path.reduce<unknown>((value, key) => (value as Record<PropertyKey, unknown>)[key], copy) as Record<string, unknown>
    for (const key of issue.keys) delete holder[key]
  }
  return copy
}

/**
 * Reads a release's manifest. A server passes its own version as `haku`: it refuses a release that names a newer Haku,
 * and ignores settings it doesn't know in one that names this Haku or an older one (HAK-604). Without it, as in
 * haku-sdk, every setting must be known.
 */
export function readManifest(bytes: Uint8Array, repository: string, version: string, haku?: string) {
  if (bytes.length > manifestMaxBytes) throw new ExtensionReleaseError('INVALID_EXTENSION_MANIFEST')
  const input = json(bytes)
  const named = namedHaku(input)
  if (haku !== undefined && named !== undefined && !hakuIsAtLeast(haku, named)) {
    throw new ExtensionReleaseError('INCOMPATIBLE_EXTENSION', undefined, undefined, named)
  }
  if (input && typeof input === 'object' && ('formatVersion' in input && input.formatVersion !== 1
    || 'compatibility' in input && input.compatibility && typeof input.compatibility === 'object'
      && 'serverMajor' in input.compatibility && input.compatibility.serverMajor !== 1)) {
    throw new ExtensionReleaseError('INCOMPATIBLE_EXTENSION')
  }
  let parsed = v1ExtensionManifestSchema.safeParse(input)
  if (!parsed.success && haku !== undefined && named !== undefined && onlyUnknown(parsed.error.issues)) {
    parsed = v1ExtensionManifestSchema.safeParse(withoutUnknown(input, parsed.error.issues))
  }
  if (!parsed.success) {
    // Settings this server doesn't know, with nothing else wrong, mean the release was made for a newer Haku (HAK-603).
    throw new ExtensionReleaseError(onlyUnknown(parsed.error.issues) ? 'INCOMPATIBLE_EXTENSION' : 'INVALID_EXTENSION_MANIFEST', undefined, fileIssues(manifestPath, fieldIssues(parsed.error)))
  }
  const manifest = parsed.data
  if (manifest.repository !== repository || manifest.version !== version) throw new ExtensionReleaseError('EXTENSION_SOURCE_MISMATCH')
  // An icon alone is not an extension, so it doesn't count here. Its .png can't share a path with the others.
  const paths = [
    ...manifest.widgets.map(widget => widget.path), ...(manifest.complications ?? []).map(complication => complication.path), ...(manifest.capabilities ?? []).map(capability => capability.path),
    ...(manifest.runtime ? [manifest.runtime.module.path] : []), ...(manifest.icons ? [manifest.icons.path] : []),
  ]
  // Images alone aren't an extension either, but no two files may share a path.
  const images = Object.values(manifest.images ?? {}).flatMap(image => [image.file.path, ...(image.dark ? [image.dark.path] : [])])
  const every = [...paths, ...images]
  if (!paths.length || new Set(every).size !== every.length || every.includes(manifestPath)
    || /^haku[.-]/.test(manifest.id) && manifest.repository !== hakuRepository) {
    throw new ExtensionReleaseError('INVALID_EXTENSION_MANIFEST')
  }
  return manifest
}

/**
 * Whether a release's manifest can run on this server (K11), without reading its other files. Opening or installing
 * the release still runs every check, including the file digests.
 */
export function releaseCompatibility(bytes: Uint8Array, repository: string, version: string, haku: string) {
  try {
    readManifest(bytes, repository, version, haku)
    return { compatibility: 'compatible', needsHaku: null } as const
  } catch (error) {
    if (!(error instanceof ExtensionReleaseError) || error.code !== 'INCOMPATIBLE_EXTENSION') return { compatibility: 'invalid', needsHaku: null } as const
    return { compatibility: 'incompatible', needsHaku: error.needsHaku ?? null } as const
  }
}

export async function validateExtensionRelease(
  bytes: Uint8Array, repository: string, version: string, read: (path: string, maxBytes: number) => Promise<Uint8Array>,
  haku?: string,
) {
  const manifest = readManifest(bytes, repository, version, haku)
  async function verified(ref: V1ExtensionManifest['widgets'][number], limit: number) {
    const data = await read(ref.path, limit)
    const received = sha256(data)
    if (data.length > limit || received !== ref.sha256) {
      throw new ExtensionReleaseError('EXTENSION_ARTIFACT_MISMATCH', { path: ref.path, expectedSha256: ref.sha256, receivedSha256: received })
    }
    return data
  }
  const checked = async (ref: V1ExtensionManifest['widgets'][number], limit: number) => json(await verified(ref, limit))
  const capabilities: V2CapabilityDefinition[] = []
  for (const ref of manifest.capabilities ?? []) {
    const result = v2CapabilityDefinitionSchema.safeParse(await checked(ref, capabilityMaxBytes))
    if (!result.success) throw new ExtensionReleaseError('INVALID_EXTENSION_CAPABILITY', undefined, fileIssues(ref.path, fieldIssues(result.error)))
    const { name } = result.data
    if (!name.startsWith(manifest.id + '.') || Object.hasOwn(v2StandardCapabilities, name)) {
      throw new ExtensionReleaseError('INVALID_EXTENSION_CAPABILITY', undefined, fileIssue(ref.path, `Name the capability ${manifest.id}.<name>.v<number>.`))
    }
    if (capabilities.some(item => item.name === name)) {
      throw new ExtensionReleaseError('INVALID_EXTENSION_CAPABILITY', undefined, fileIssue(ref.path, `${name} is defined twice.`))
    }
    capabilities.push(result.data)
  }
  // Widgets get the shared parser over the standard capabilities and this release's own, so a widget may read only
  // those (ADR-042). Its fit is checked when its author builds it (SDK CLI), never here.
  const registry = { ...v2CapabilityRegistry(capabilities), ...standardRegistry }
  const keys = new Set<string>()
  async function readPackage(ref: V1ExtensionManifest['widgets'][number]): Promise<WidgetPackage> {
    const data = await verified(ref, developmentEnvelope.bytes)
    if ((json(data) as { formatVersion?: unknown } | undefined)?.formatVersion !== 1) {
      throw new ExtensionReleaseError('INVALID_EXTENSION_ARTIFACT', undefined, fileIssue(ref.path, 'Haku runs widget format 1. Build the widget with the current haku-sdk.'))
    }
    const parsed = parseManifest(new TextDecoder().decode(data), registry)
    const errors = parsed.diagnostics.filter(diagnostic => diagnostic.severity === 'error')
    if (errors.length || !parsed.manifest) throw new ExtensionReleaseError('INVALID_EXTENSION_ARTIFACT', undefined, fileIssues(ref.path, errors.map(diagnosticIssue)))
    const { key } = parsed.manifest
    if (!key.startsWith(manifest.id + '.') || keys.has(key)) {
      throw new ExtensionReleaseError('INVALID_EXTENSION_ARTIFACT', undefined, fileIssue(ref.path, `Give each widget and complication a distinct key that starts with ${manifest.id}.`))
    }
    keys.add(key)
    return parsed.manifest
  }
  const widgets: WidgetManifest[] = []
  for (const ref of manifest.widgets) {
    const widget = await readPackage(ref)
    if (!isWidget(widget)) throw new ExtensionReleaseError('INVALID_EXTENSION_ARTIFACT', undefined, fileIssue(ref.path, 'This is a complication. List it under complications.'))
    widgets.push(widget)
  }
  const complications: ComplicationManifest[] = []
  for (const ref of manifest.complications ?? []) {
    const complication = await readPackage(ref)
    if (isWidget(complication)) throw new ExtensionReleaseError('INVALID_EXTENSION_ARTIFACT', undefined, fileIssue(ref.path, 'This is a widget. List it under widgets.'))
    complications.push(complication)
  }
  let runtimeModule: string | undefined
  if (manifest.runtime) {
    const ref = manifest.runtime.module
    const data = await read(ref.path, runtimeModuleMaxBytes)
    const received = sha256(data)
    if (data.length > runtimeModuleMaxBytes || received !== ref.sha256) {
      throw new ExtensionReleaseError('EXTENSION_ARTIFACT_MISMATCH', { path: ref.path, expectedSha256: ref.sha256, receivedSha256: received })
    }
    try { runtimeModule = new TextDecoder('utf-8', { fatal: true }).decode(data) }
    catch { throw new ExtensionReleaseError('INVALID_EXTENSION_ARTIFACT', undefined, fileIssue(ref.path, 'The module is not UTF-8 text.')) }
  }
  const iconFile = manifest.iconFile && await readIconFile(manifest.iconFile, read)
  let icons: ExtensionIconSet['icons'] | undefined
  if (manifest.icons) {
    const result = extensionIconSetSchema.safeParse(await checked(manifest.icons, extensionIconLimits.fileBytes))
    if (!result.success) throw new ExtensionReleaseError('INVALID_EXTENSION_ARTIFACT', undefined, fileIssues(manifest.icons.path, fieldIssues(result.error)))
    icons = result.data.icons
  }
  // A widget may name this release's own icons only if the release draws them. Another extension's icons are checked
  // against what is installed, by the server.
  const missing = ownIconsMissing(manifest, [...widgets, ...complications, ...(manifest.icon ? [manifest.icon] : [])], icons)
  if (missing.length) {
    throw new ExtensionReleaseError('INVALID_EXTENSION_ARTIFACT', undefined,
      fileIssue(manifest.icons?.path ?? manifestPath, `The release uses ${missing.slice(0, 5).join(', ')}${missing.length > 5 ? '…' : ''}, which it doesn't draw. Add ${missing.length > 1 ? 'them' : 'it'} to icons.json.`))
  }
  const images = await readImages(manifest, [...widgets, ...complications], verified)
  return { manifest, widgets, complications, capabilities, runtimeModule, iconFile, icons, images, manifestDigest: sha256(bytes) }
}

/** An image file of a release, as it came: Haku draws its own copy (HAK-840). */
export type ExtensionImageFile = { data: Uint8Array; width: number; height: number }
export type ExtensionImageFiles = Record<string, { file: ExtensionImageFile; dark?: ExtensionImageFile }>

/** A WebP's width and height from its header, or undefined when the bytes aren't a WebP Haku reads. */
function webpSize(bytes: Uint8Array) {
  const data = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (data.length < 30 || data.toString('latin1', 0, 4) !== 'RIFF' || data.toString('latin1', 8, 12) !== 'WEBP') return undefined
  const chunk = data.toString('latin1', 12, 16)
  if (chunk === 'VP8X') return { width: 1 + data.readUIntLE(24, 3), height: 1 + data.readUIntLE(27, 3) }
  if (chunk === 'VP8L' && data[20] === 0x2f) {
    const bits = data.readUInt32LE(21)
    return { width: 1 + (bits & 0x3fff), height: 1 + ((bits >> 14) & 0x3fff) }
  }
  if (chunk === 'VP8 ' && data.readUIntBE(23, 3) === 0x9d012a) return { width: data.readUInt16LE(26) & 0x3fff, height: data.readUInt16LE(28) & 0x3fff }
  return undefined
}

/**
 * Reads and checks a release's images: PNG or WebP, at most 1 MB and 2048 pixels a side. Only the release's own widgets
 * may name them, and each one they name must be there.
 */
async function readImages(manifest: V1ExtensionManifest, used: unknown, verified: (ref: { path: string; sha256: string }, limit: number) => Promise<Uint8Array>) {
  const images: ExtensionImageFiles = {}
  const readOne = async (ref: { path: string; sha256: string }): Promise<ExtensionImageFile> => {
    const data = await verified(ref, extensionImageLimits.fileBytes)
    const size = pngSize(data) ?? webpSize(data)
    const { pixels, fileBytes } = extensionImageLimits
    if (!size || data.length > fileBytes || !size.width || !size.height || size.width > pixels || size.height > pixels) {
      throw new ExtensionReleaseError('INVALID_EXTENSION_ARTIFACT', undefined,
        fileIssue(ref.path, `An image must be a PNG or WebP of at most ${fileBytes / 1024 / 1024} MB and ${pixels} pixels a side.`))
    }
    return { data, ...size }
  }
  let total = 0
  for (const [name, { file, dark }] of Object.entries(manifest.images ?? {}).sort(([a], [b]) => a < b ? -1 : 1)) {
    images[name] = { file: await readOne(file), ...(dark ? { dark: await readOne(dark) } : {}) }
    total += images[name].file.data.length + (images[name].dark?.data.length ?? 0)
    if (total > extensionImageLimits.releaseBytes) {
      throw new ExtensionReleaseError('INVALID_EXTENSION_ARTIFACT', undefined,
        fileIssue(file.path, `A release's images may have ${extensionImageLimits.releaseBytes / 1024 / 1024} MB in all.`))
    }
  }
  const wrong = [...imageNamesIn(used)].filter(name => {
    const parts = extensionImageParts(name)
    return parts?.extension !== manifest.id || !Object.hasOwn(images, parts.image)
  }).sort()
  if (wrong.length) {
    throw new ExtensionReleaseError('INVALID_EXTENSION_ARTIFACT', undefined, fileIssue(manifestPath,
      `The widgets show ${wrong.slice(0, 5).join(', ')}${wrong.length > 5 ? '…' : ''}. A widget may show only its own extension's images, and the release must include them.`))
  }
  return images
}

/** The release's own icon names that its widgets, complications or card use but its icons.json lacks. */
export function ownIconsMissing(manifest: Pick<V1ExtensionManifest, 'id'>, used: unknown, icons: Record<string, unknown> | undefined) {
  return [...iconNamesIn(used)].filter(name => {
    const parts = extensionIconParts(name)
    return parts?.extension === manifest.id && !Object.hasOwn(icons ?? {}, parts.icon)
  }).sort()
}

import { createHash } from 'node:crypto'
import {
  fieldIssues, v1ExtensionManifestSchema, v1JsonConnectorSchema, v2CapabilityDefinitionSchema, v2CapabilityRegistry,
  v2StandardCapabilities, v2WidgetPackageMaxBytes, v2WidgetPackageSchemaFor,
} from '@haku/contracts'
import type { FieldIssue, V1ExtensionManifest, V1JsonConnector, V2CapabilityDefinition, V2WidgetPackage } from '@haku/contracts'

export const manifestPath = 'haku-extension.json'
export const manifestMaxBytes = 32 * 1024
export const connectorMaxBytes = 16 * 1024
export const capabilityMaxBytes = 64 * 1024
/** The largest runtime module a release may ship (ADR-041). */
export const runtimeModuleMaxBytes = 1024 * 1024

type ReleaseErrorCode = 'INVALID_EXTENSION_MANIFEST' | 'INCOMPATIBLE_EXTENSION' | 'EXTENSION_SOURCE_MISMATCH'
  | 'EXTENSION_ARTIFACT_MISMATCH' | 'INVALID_EXTENSION_ARTIFACT' | 'INVALID_EXTENSION_CAPABILITY'

/** The release file whose bytes didn't match the digest its manifest lists (K10). */
export type ArtifactMismatch = { path: string; expectedSha256: string; receivedSha256: string }

export class ExtensionReleaseError extends Error {
  readonly code: ReleaseErrorCode
  readonly artifact?: ArtifactMismatch
  /** What is wrong with a widget or capability file, with paths that start at the file's path in the release. */
  readonly issues?: FieldIssue[]

  constructor(code: ReleaseErrorCode, artifact?: ArtifactMismatch, issues?: FieldIssue[]) {
    super(code)
    this.code = code
    this.artifact = artifact
    this.issues = issues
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

export function sha256(bytes: Uint8Array) {
  return createHash('sha256').update(bytes).digest('hex')
}

function json(bytes: Uint8Array) {
  try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as unknown }
  catch { return undefined }
}

function readManifest(bytes: Uint8Array, repository: string, version: string) {
  if (bytes.length > manifestMaxBytes) throw new ExtensionReleaseError('INVALID_EXTENSION_MANIFEST')
  const input = json(bytes)
  if (input && typeof input === 'object' && ('formatVersion' in input && input.formatVersion !== 1
    || 'compatibility' in input && input.compatibility && typeof input.compatibility === 'object'
      && 'serverMajor' in input.compatibility && input.compatibility.serverMajor !== 1)) {
    throw new ExtensionReleaseError('INCOMPATIBLE_EXTENSION')
  }
  const parsed = v1ExtensionManifestSchema.safeParse(input)
  if (!parsed.success) throw new ExtensionReleaseError('INVALID_EXTENSION_MANIFEST', undefined, fileIssues(manifestPath, fieldIssues(parsed.error)))
  const manifest = parsed.data
  if (manifest.repository !== repository || manifest.version !== version) throw new ExtensionReleaseError('EXTENSION_SOURCE_MISMATCH')
  const paths = [
    ...manifest.widgets.map(widget => widget.path), ...(manifest.capabilities ?? []).map(capability => capability.path),
    ...(manifest.connector ? [manifest.connector.path] : []), ...(manifest.runtime ? [manifest.runtime.module.path] : []),
  ]
  if (!paths.length || new Set(paths).size !== paths.length || paths.includes(manifestPath) || /^haku[.-]/.test(manifest.id)) {
    throw new ExtensionReleaseError('INVALID_EXTENSION_MANIFEST')
  }
  return manifest
}

/**
 * Whether a release's manifest can run on this server (K11), without reading its other files. Opening or installing
 * the release still runs every check, including the file digests.
 */
export function releaseCompatibility(bytes: Uint8Array, repository: string, version: string) {
  const input = json(bytes)
  const declared = input && typeof input === 'object' && 'compatibility' in input && input.compatibility
    && typeof input.compatibility === 'object' && 'serverMajor' in input.compatibility ? input.compatibility.serverMajor : undefined
  const serverMajor = Number.isSafeInteger(declared) && (declared as number) > 0 ? declared as number : null
  try {
    readManifest(bytes, repository, version)
    return { compatibility: 'compatible', serverMajor } as const
  } catch (error) {
    const incompatible = error instanceof ExtensionReleaseError && error.code === 'INCOMPATIBLE_EXTENSION'
    return { compatibility: incompatible ? 'incompatible' : 'invalid', serverMajor } as const
  }
}

export async function validateExtensionRelease(
  bytes: Uint8Array, repository: string, version: string, read: (path: string, maxBytes: number) => Promise<Uint8Array>,
) {
  const manifest = readManifest(bytes, repository, version)
  async function checked(ref: V1ExtensionManifest['widgets'][number], limit: number) {
    const data = await read(ref.path, limit)
    const received = sha256(data)
    if (data.length > limit || received !== ref.sha256) {
      throw new ExtensionReleaseError('EXTENSION_ARTIFACT_MISMATCH', { path: ref.path, expectedSha256: ref.sha256, receivedSha256: received })
    }
    return json(data)
  }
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
  // Capabilities of other installed extensions are checked when the release is installed.
  const schema = v2WidgetPackageSchemaFor({ ...v2CapabilityRegistry(capabilities), ...v2StandardCapabilities }, { allowUnknownCapabilities: true })
  const widgets: V2WidgetPackage[] = []
  for (const ref of manifest.widgets) {
    const widget = schema.safeParse(await checked(ref, v2WidgetPackageMaxBytes))
    if (!widget.success) throw new ExtensionReleaseError('INVALID_EXTENSION_ARTIFACT', undefined, fileIssues(ref.path, fieldIssues(widget.error)))
    if (!widget.data.key.startsWith(manifest.id + '.') || widgets.some(item => item.key === widget.data.key)) {
      throw new ExtensionReleaseError('INVALID_EXTENSION_ARTIFACT', undefined, fileIssue(ref.path, `Give each widget a distinct key that starts with ${manifest.id}.`))
    }
    widgets.push(widget.data)
  }
  let connector: V1JsonConnector | undefined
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
    if (manifest.connector) throw new ExtensionReleaseError('INVALID_EXTENSION_MANIFEST', undefined, fileIssue(manifestPath, 'An extension has a runtime module or a connector, not both.'))
  }
  if (manifest.connector) {
    const result = v1JsonConnectorSchema.safeParse(await checked(manifest.connector, connectorMaxBytes))
    if (!result.success) throw new ExtensionReleaseError('INVALID_EXTENSION_ARTIFACT')
    connector = result.data
  }
  return { manifest, widgets, capabilities, connector, runtimeModule, manifestDigest: sha256(bytes) }
}

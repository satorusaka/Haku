// The .haku file (HAK-600): one extension release in one file, for trying it on a server before it is published. It is
// gzipped JSON: haku-extension.json and every file it lists, by path. `haku pack` writes it and the server reads it,
// with the same checks a published release gets.
import { gunzip, gzipSync } from 'node:zlib'
import { ExtensionReleaseError, manifestMaxBytes, manifestPath, validateExtensionRelease } from './release.ts'

/** The largest file, and the largest it may unpack to. A release at every limit is about 15 MB, 11 of them images. */
export const extensionFileMaxBytes = 16 * 1024 * 1024
/** A file that isn't a .haku file has problems of its own; what is wrong inside one keeps the release check's codes. */
const invalid = (message: string, path = '') => new ExtensionReleaseError('INVALID_EXTENSION_FILE', undefined, [{ path: path && ('/' + path).slice(0, 512), code: 'INVALID', message: message.slice(0, 512) }])
const tooLarge = () => invalid('The file is larger than 16 MB.')
const notOurs = () => invalid('This isn’t an extension packed with haku pack.')

/** Icons and images are the only files that aren't text. */
const encoding = (path: string) => /\.(?:png|webp)$/.test(path) ? 'base64' as const : 'utf8' as const

export function packExtensionFile(files: ReadonlyMap<string, Buffer>) {
  const contents = Object.fromEntries([...files].sort(([a], [b]) => a < b ? -1 : 1).map(([path, bytes]) => [path, bytes.toString(encoding(path))]))
  const bytes = gzipSync(JSON.stringify({ formatVersion: 1, files: contents }), { level: 9 })
  if (bytes.length > extensionFileMaxBytes) throw tooLarge()
  return bytes
}

/** Such as `air-quality-1.0.0.haku` for demo.air-quality 1.0.0. */
export const extensionFileName = ({ id, version }: { id: string; version: string }) => `${id.slice(id.lastIndexOf('.') + 1)}-${version}.haku`

function unpack(bytes: Uint8Array) {
  return new Promise<Buffer>((resolve, reject) => gunzip(bytes, { maxOutputLength: extensionFileMaxBytes }, (error, unpacked) => {
    if (!error) resolve(unpacked)
    else reject((error as NodeJS.ErrnoException).code === 'ERR_BUFFER_TOO_LARGE' ? tooLarge() : notOurs())
  }))
}

function readFiles(unpacked: Buffer) {
  let input: unknown
  try { input = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(unpacked)) } catch { throw notOurs() }
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw notOurs()
  const { formatVersion, files, ...unknown } = input as Record<string, unknown>
  if (formatVersion !== 1 || Object.keys(unknown).length || !files || typeof files !== 'object' || Array.isArray(files)) throw notOurs()
  const entries = Object.entries(files)
  if (!entries.every((entry): entry is [string, string] => typeof entry[1] === 'string')) throw notOurs()
  return new Map(entries.map(([path, text]) => [path, Buffer.from(text, encoding(path))]))
}

/** Whatever the manifest says of itself. A manifest that isn't one is left for the release check to refuse. */
function claims(manifest: Buffer): { repository?: unknown; version?: unknown } {
  if (manifest.length > manifestMaxBytes) return {}
  try { return JSON.parse(manifest.toString()) as object ?? {} } catch { return {} }
}

/** Reads and checks a .haku file. It must hold exactly the files its manifest lists. A server passes its own version as `haku`. */
export async function readExtensionFile(bytes: Uint8Array, haku?: string) {
  if (bytes.length > extensionFileMaxBytes) throw tooLarge()
  const files = readFiles(await unpack(bytes))
  const manifest = files.get(manifestPath)
  if (!manifest) throw notOurs()
  // The file names its own repository and version: nothing outside it says what they should be.
  const { repository, version } = claims(manifest)
  const unread = new Set(files.keys())
  unread.delete(manifestPath)
  const release = await validateExtensionRelease(manifest, String(repository), String(version), async path => {
    const file = files.get(path)
    if (!file) throw invalid(`The file doesn’t have ${path}, which its manifest lists.`, path)
    unread.delete(path)
    return file
  }, haku)
  const [extra] = unread
  if (extra !== undefined) throw invalid(`The file has ${extra}, which its manifest doesn’t list.`, extra)
  return release
}

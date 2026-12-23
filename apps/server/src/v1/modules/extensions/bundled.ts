import { readFile, readdir } from 'node:fs/promises'
import type { Pool } from 'pg'
import { hakuRepository, manifestPath, validateExtensionRelease } from '@haku/extension-host/release'
import { inV1Transaction } from '../../database.ts'
import { activateBundledRelease } from './store.ts'
import { withDrawnIcon } from './icons.ts'
import type { ExtensionRelease } from './icons.ts'

/** The first-party extensions in the server image, each built with `npm run haku -- build extensions/<name>`. */
export const bundledExtensionsFolder = new URL('../../../../../../extensions/', import.meta.url)

/** Reads and checks every extension that comes with Haku, by folder name. */
export async function readBundledExtensions({ homeAssistant = true } = {}): Promise<ExtensionRelease[]> {
  const names = (await readdir(bundledExtensionsFolder, { withFileTypes: true })).filter(entry => entry.isDirectory()).map(entry => entry.name)
    .filter(name => name !== 'home-assistant' || homeAssistant).sort()
  return Promise.all(names.map(async name => {
    const folder = new URL(`${name}/`, bundledExtensionsFolder)
    const manifest = await readFile(new URL(manifestPath, folder))
    const { version } = JSON.parse(manifest.toString()) as { version: string }
    return withDrawnIcon(await validateExtensionRelease(manifest, hakuRepository, version, path => readFile(new URL(path, folder))))
  }))
}

/** Makes this build of a bundled extension the running one. Does nothing when it already is. */
export async function syncBundledExtension(pool: Pool, release: ExtensionRelease) {
  await inV1Transaction(pool, db => activateBundledRelease(db, release))
}

/** Stores the extensions that come with Haku when the server starts. One that fails keeps the build it had. */
export async function syncBundledExtensions(pool: Pool, report: (id: string, error: unknown) => void, options?: { homeAssistant: boolean }) {
  for (const release of await readBundledExtensions(options)) {
    try { await syncBundledExtension(pool, release) } catch (error) { report(release.manifest.id, error) }
  }
}

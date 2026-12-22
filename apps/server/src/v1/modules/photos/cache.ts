import { mkdir, readdir, readFile, rename, rm, stat, utimes, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

// Photos from connections, as displays show them, on disk (HAK-543). Everything here can be fetched again, so it isn't
// backed up and losing it only costs time. Uploaded background images live in the database instead.

export const photoCacheBytes = 2 * 1024 * 1024 * 1024
const extension = '.webp'
const unfinished = extension + '.tmp'

export type PhotoCache = ReturnType<typeof createPhotoCache>

/**
 * Keeps up to `maximumBytes` in `directory`, dropping the least recently used first. Requests for something already
 * being made share that work. When the directory can't be written, photos are made each time and `onProblem` hears once.
 */
export function createPhotoCache({ directory, maximumBytes = photoCacheBytes, onProblem }: {
  directory: string; maximumBytes?: number; onProblem?: () => void
}) {
  /** Sizes by key, least recently used first. */
  const entries = new Map<string, number>()
  const making = new Map<string, Promise<Buffer | undefined>>()
  const pathOf = (key: string) => join(directory, key + extension)
  let used = 0
  let told = false

  function problem() {
    if (!told) onProblem?.()
    told = true
  }

  let ready: Promise<void> | undefined
  /** What an earlier run left, in the order it was last used. */
  const open = () => ready ??= (async () => {
    await mkdir(directory, { recursive: true })
    const names = await readdir(directory)
    await Promise.all(names.filter(name => name.endsWith(unfinished)).map(name => rm(join(directory, name), { force: true })))
    const found = await Promise.all(names.filter(name => name.endsWith(extension)).map(async name => {
      const { size, mtimeMs } = await stat(join(directory, name))
      return { key: name.slice(0, -extension.length), size, mtimeMs }
    }))
    for (const { key, size } of found.sort((a, b) => a.mtimeMs - b.mtimeMs)) {
      entries.set(key, size)
      used += size
    }
  })().catch(problem)

  function forget(key: string) {
    used -= entries.get(key) ?? 0
    entries.delete(key)
  }

  async function read(key: string) {
    const size = entries.get(key)
    if (size === undefined) return undefined
    try {
      const data = await readFile(pathOf(key))
      entries.delete(key)
      entries.set(key, size)
      const now = new Date()
      void utimes(pathOf(key), now, now).catch(() => undefined)
      return data
    } catch {
      forget(key)
      return undefined
    }
  }

  async function keep(key: string, data: Buffer) {
    if (data.length > maximumBytes) return
    try {
      await writeFile(join(directory, key + unfinished), data)
      await rename(join(directory, key + unfinished), pathOf(key))
      forget(key)
      entries.set(key, data.length)
      used += data.length
      for (const old of entries.keys()) {
        if (used <= maximumBytes) break
        forget(old)
        await rm(pathOf(old), { force: true })
      }
    } catch {
      problem()
    }
  }

  return {
    /** The picture under `key` (letters, digits, `-` and `_`), made when it isn't here. A failure isn't kept. */
    get(key: string, make: () => Promise<Buffer | undefined>) {
      let pending = making.get(key)
      if (!pending) {
        pending = (async () => {
          await open()
          const cached = await read(key)
          if (cached) return cached
          const data = await make()
          if (data) await keep(key, data)
          return data
        })().finally(() => making.delete(key))
        making.set(key, pending)
      }
      return pending
    },
  }
}

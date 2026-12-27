import { existsSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const compiled = fileURLToPath(new URL('../dist', import.meta.url))

/**
 * The folder the sandbox and calendar processes start from, and may read. Node loads a compiler to run TypeScript, about
 * 20 MB in each of these processes, so the Haku image has them compiled (scripts/build.mjs). Elsewhere they run from
 * source, so a change never meets an old build. In the `haku-sdk` package everything is compiled already.
 */
export function processFolder(production = process.env.NODE_ENV === 'production') {
  if (!import.meta.url.endsWith('.ts')) return { folder: here, extension: 'js' }
  if (production && existsSync(`${compiled}/runner.js`)) return { folder: compiled, extension: 'js' }
  return { folder: here, extension: 'ts' }
}

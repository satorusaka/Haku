// The files docs/sdk/getting-started.md prints, by path: each code block that follows a line ending in `path`:
import { readFile } from 'node:fs/promises'

export async function guideFiles() {
  const text = await readFile(new URL('../../../docs/sdk/getting-started.md', import.meta.url), 'utf8')
  return new Map([...text.matchAll(/`([\w./-]+)`:\n\n```\w+\n(.*?\n)```/gs)].map(([, path, code]) => [path, code]))
}

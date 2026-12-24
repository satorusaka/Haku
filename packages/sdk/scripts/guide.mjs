// The files apps/docs/content/extend/make-an-extension.md prints, by path: each code block that follows a line ending in `path`:
import { readFile } from 'node:fs/promises'

export async function guideFiles() {
  const text = await readFile(new URL('../../../apps/docs/content/extend/make-an-extension.md', import.meta.url), 'utf8')
  return new Map([...text.matchAll(/`([\w./-]+)`:\n\n```\w+\n(.*?\n)```/gs)].map(([, path, code]) => [path, code]))
}

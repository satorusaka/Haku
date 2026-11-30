// Builds the release files from src/index.ts with the SDK and writes haku-extension.json with their digests.
//   node examples/extension-contributions/build-release.mjs [--out dir]
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = fileURLToPath(new URL('.', import.meta.url))
const cli = fileURLToPath(new URL('../../packages/sdk/src/cli.ts', import.meta.url))

export async function buildRelease(out = resolve(here, 'release')) {
  for (const file of await readdir(out).catch(() => [])) if (file.endsWith('.json')) await rm(resolve(out, file))
  execFileSync(process.execPath, [cli, 'build', resolve(here, 'src/index.ts'), '--out', out], { stdio: 'inherit' })
  const files = (await readdir(out)).sort()
  const artifacts = async suffix => Promise.all(files.filter(file => file.endsWith(suffix)).map(async path => ({
    path, sha256: createHash('sha256').update(await readFile(resolve(out, path))).digest('hex'),
  })))
  const manifest = {
    formatVersion: 1,
    id: 'example.contributions',
    title: 'Example contributions',
    repository: 'example-public/haku-example-contributions',
    version: '1.0.0',
    compatibility: { serverMajor: 1 },
    widgets: await artifacts('.widget.json'),
    capabilities: await artifacts('.capability.json'),
  }
  await writeFile(resolve(out, 'haku-extension.json'), JSON.stringify(manifest, null, 2) + '\n')
  return out
}

if (import.meta.url === new URL(process.argv[1], 'file:').href) {
  const at = process.argv.indexOf('--out')
  await buildRelease(at > 0 ? resolve(process.argv[at + 1]) : undefined)
}

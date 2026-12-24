// Starts an extension with a packed haku-sdk in an empty folder outside this repository, as an author does, and takes it
// as far as publishing: node packages/sdk/scripts/try-package.mjs <haku-sdk.tgz>
import { execFileSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const [tarball] = process.argv.slice(2)
if (!tarball) throw Error('Usage: node packages/sdk/scripts/try-package.mjs <haku-sdk.tgz>')
const sdk = resolve(tarball)
const parent = await mkdtemp(join(tmpdir(), 'haku-extension-'))
const run = (cwd, command, ...args) => {
  console.log(`\n$ ${command} ${args.join(' ')}`)
  execFileSync(command, args, { cwd, stdio: 'inherit' })
}
try {
  run(parent, 'npx', '--yes', `file:${sdk}`, 'init', 'haku-air-quality', '--repository', 'demo/haku-air-quality')
  const folder = join(parent, 'haku-air-quality')
  // This version may not be on npm yet, so the packed one takes its place.
  run(folder, 'npm', 'install', '--save-dev', '--no-audit', '--no-fund', sdk)
  run(folder, 'npm', 'run', 'check')
  run(folder, 'npm', 'test')
  run(folder, 'npx', 'haku', 'build')
  run(folder, 'npx', 'haku', 'verify')
} finally { await rm(parent, { recursive: true, force: true }) }

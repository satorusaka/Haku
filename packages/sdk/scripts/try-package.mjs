// Follows the getting started guide in an empty folder outside this repository, with a packed haku-sdk and the files as
// the guide prints them: node packages/sdk/scripts/try-package.mjs <haku-sdk.tgz>
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { guideFiles } from './guide.mjs'

const [tarball] = process.argv.slice(2)
if (!tarball) throw Error('Usage: node packages/sdk/scripts/try-package.mjs <haku-sdk.tgz>')
const repository = fileURLToPath(new URL('../../..', import.meta.url))
const { devDependencies } = JSON.parse(await readFile(join(repository, 'package.json'), 'utf8'))
const folder = await mkdtemp(join(tmpdir(), 'haku-extension-'))
const run = (command, ...args) => {
  console.log(`\n$ ${command} ${args.join(' ')}`)
  execFileSync(command, args, { cwd: folder, stdio: 'inherit' })
}
try {
  for (const [name, text] of await guideFiles()) {
    await mkdir(dirname(join(folder, name)), { recursive: true })
    await writeFile(join(folder, name), text)
  }
  await writeFile(join(folder, 'package.json'), JSON.stringify({ name: 'haku-air-quality', private: true, type: 'module' }))
  run('npm', 'install', '--save-dev', '--no-audit', '--no-fund', resolve(tarball), ...['typescript', '@types/node'].map(name => `${name}@${devDependencies[name]}`))
  run('npx', 'tsc')
  run('node', '--test')
  run('npx', 'haku', 'build')
  run('npx', 'haku', 'verify')
} finally { await rm(folder, { recursive: true, force: true }) }

// Compiles the processes Haku starts beside the server into dist, for the image (see src/process-folder.ts).
import { cp, readFile, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const root = fileURLToPath(new URL('..', import.meta.url))
const { dependencies } = JSON.parse(await readFile(`${root}/package.json`, 'utf8'))
await rm(`${root}/dist`, { recursive: true, force: true })
await build({
  absWorkingDir: root, entryPoints: ['src/runner.ts', 'src/calendar-worker.ts'], outdir: 'dist',
  bundle: true, format: 'esm', platform: 'node', target: 'node24', external: Object.keys(dependencies), legalComments: 'none', logLevel: 'warning',
})
// The runner reads it beside itself.
await cp(`${root}/src/sandbox-globals.js`, `${root}/dist/sandbox-globals.js`)

import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { checkEnvironment } from './stack.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
checkEnvironment(process.env)

function run(command, args, env = process.env) {
  console.log('\n> ' + [command, ...args].join(' '))
  const result = spawnSync(command, args, { cwd: root, env, stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.signal) throw new Error(`Verification command interrupted by ${result.signal}`)
  if (result.status !== 0) process.exit(result.status ?? 1)
}

const node = process.execPath
run(node, ['dev/v3/e2e.mjs'])
run(node, ['dev/v3/review.mjs'])
run(node, ['dev/v3/gallery.mjs'])

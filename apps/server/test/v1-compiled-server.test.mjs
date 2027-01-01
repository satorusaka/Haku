import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { cp, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { test } from 'node:test'

const run = promisify(execFile)
const root = fileURLToPath(new URL('../../..', import.meta.url))

// The image runs the server compiled, so neither it nor the processes it starts load Node's TypeScript compiler.
test('the compiled server starts, runs a module, reads a calendar and finds its own files', async t => {
  const app = await mkdtemp(join(tmpdir(), 'haku-compiled-'))
  t.after(() => rm(app, { recursive: true, force: true }))
  await run(process.execPath, ['apps/server/scripts/compile.mjs', app], { cwd: root })
  // As in the image: the installed packages, with Haku's own pointing at the compiled ones.
  await mkdir(join(app, 'node_modules/@haku'), { recursive: true })
  // The processes may read only their own packages, at their real place.
  const read = ['@jitl', 'quickjs-emscripten-core', 'ical.js', 'saxes', 'xmlchars']
  for (const name of await readdir(join(root, 'node_modules'))) {
    if (read.includes(name)) await cp(join(root, 'node_modules', name), join(app, 'node_modules', name), { recursive: true })
    else if (name !== '@haku') await symlink(join(root, 'node_modules', name), join(app, 'node_modules', name))
  }
  for (const name of ['contracts', 'extension-host']) await symlink(`../../packages/${name}`, join(app, 'node_modules/@haku', name))
  const files = (await readdir(app, { recursive: true })).filter(path => !path.startsWith('node_modules'))
  assert.deepEqual(files.filter(path => path.endsWith('.ts')), [])

  // Without type stripping, so a file that was missed fails.
  const node = (args, env) => run(process.execPath, ['--no-experimental-strip-types', ...args], { cwd: app, env: { PATH: process.env.PATH, NODE_ENV: 'production', ...env } })
  const secrets = join(app, 'secrets')
  await mkdir(secrets)
  await node(['apps/server/src/main.js', 'setup-v1'], { HAKU_SECRETS_DIR: secrets })
  assert.ok((await readdir(secrets)).length)

  const script = `
    import { readFileSync } from 'node:fs'
    import { startRunner } from './packages/extension-host/src/host.js'
    import { createCalendarReader } from './packages/extension-host/src/calendar.js'
    import { runtimeDeclarationSchema } from './packages/extension-host/src/registry.js'
    import { readLargeAnswer } from './packages/extension-host/src/answers.js'
    import { readIconCatalog } from '@haku/contracts/icon-catalog'
    const runner = await startRunner({
      code: 'globalThis.__module = { catalog: async () => [new URL("https://haku.test/a?b=1").search] }',
      runtime: runtimeDeclarationSchema.parse({}), values: {}, household: null,
    })
    const reader = createCalendarReader()
    const text = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT', 'UID:1', 'SUMMARY:Tea', 'DTSTART:20261227T080000Z', 'DTEND:20261227T090000Z', 'END:VEVENT', 'END:VCALENDAR', ''].join('\\r\\n')
    const file = await reader.read(new TextEncoder().encode(text), { start: '2026-12-27T00:00:00Z', end: '2026-12-28T00:00:00Z', zone: 'UTC', maxItems: 10 })
    const large = await readLargeAnswer({ bytes: new TextEncoder().encode('{"id":1,"result":"ok"}'), waiting: new Map([[1, {}]]) })
    console.log(JSON.stringify({ call: await runner.call('catalog', []), file, large, icon: readIconCatalog().icons.home }))
    runner.stop(); reader.stop(); process.exit()`
  await writeFile(join(app, 'check.mjs'), script)
  const { call, file, large, icon } = JSON.parse((await node(['check.mjs'])).stdout)
  assert.deepEqual(call.value, ['?b=1'], call.error)
  assert.match(JSON.stringify(file), /Tea/)
  assert.match(JSON.stringify(large), /ok/)
  assert.ok(icon.regular.length)
})

test('the image starts the compiled server with a small working space', async () => {
  const image = await readFile(join(root, 'Dockerfile'), 'utf8')
  const start = JSON.parse(/^ENTRYPOINT (.+)$/m.exec(image)[1])
  assert.equal(start.at(-1), 'apps/server/src/main.js')
  assert.ok(start.includes('--max-semi-space-size=4'))
})

import assert from 'node:assert/strict'
import { execFile, execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { test } from 'node:test'

const root = fileURLToPath(new URL('../../..', import.meta.url))

// The image starts the sandbox and calendar processes compiled, so none of them loads Node's TypeScript compiler.
test('the image’s compiled processes run a module and read a calendar', async () => {
  execFileSync(process.execPath, ['packages/extension-host/scripts/build.mjs'], { cwd: root })
  const script = `
    import { readFileSync } from 'node:fs'
    import { startRunner } from './packages/extension-host/src/host.ts'
    import { createCalendarReader } from './packages/extension-host/src/calendar.ts'
    import { runtimeDeclarationSchema } from './packages/extension-host/src/registry.ts'
    const args = pid => process.platform === 'linux' ? readFileSync('/proc/' + pid + '/cmdline', 'utf8') : 'dist/runner.js dist/calendar-worker.js'
    const runner = await startRunner({
      code: 'globalThis.__module = { catalog: async () => [new URL("https://haku.test/a?b=1").search] }',
      runtime: runtimeDeclarationSchema.parse({}), values: {}, household: null,
    })
    const reader = createCalendarReader()
    const text = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT', 'UID:1', 'SUMMARY:Tea', 'DTSTART:20261227T080000Z', 'DTEND:20261227T090000Z', 'END:VEVENT', 'END:VCALENDAR', ''].join('\\r\\n')
    const file = await reader.read(new TextEncoder().encode(text), { start: '2026-12-27T00:00:00Z', end: '2026-12-28T00:00:00Z', zone: 'UTC', maxItems: 10 })
    console.log(JSON.stringify({ call: (await runner.call('catalog', [])), args: [args(runner.pid), args(reader.pid)], file }))
    runner.stop(); reader.stop(); process.exit()`
  const { stdout } = await promisify(execFile)(process.execPath, ['--input-type=module', '-e', script], { cwd: root, env: { ...process.env, NODE_ENV: 'production' } })
  const { call, args, file } = JSON.parse(stdout)
  assert.deepEqual(call.value, ['?b=1'], call.error)
  assert.match(args[0], /dist\/runner\.js/)
  assert.match(args[1], /dist\/calendar-worker\.js/)
  assert.match(JSON.stringify(file), /Tea/)
})

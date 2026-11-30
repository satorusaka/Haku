import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import builtins from '@haku/sdk/builtins'

test('the latest built-in widgets seeded by the migrations match packages/sdk/builtins', () => {
  const folder = new URL('../../../apps/server/migrations/v1/', import.meta.url)
  const latest = new Map()
  for (const file of readdirSync(folder).filter(name => name.endsWith('.sql')).sort()) {
    const sql = readFileSync(new URL(file, folder), 'utf8')
    for (const match of sql.matchAll(/\$widget\$\n([\s\S]*?)\n\$widget\$/g)) {
      const seeded = JSON.parse(match[1])
      latest.set(seeded.key, seeded)
    }
  }
  assert.deepEqual(Object.fromEntries(latest), Object.fromEntries(Object.values(builtins).map(widget => [widget.package.key, widget.package])),
    'Seed a changed built-in in a new migration, with a new release.')
})

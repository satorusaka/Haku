import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import builtins from '@haku/sdk/builtins'

test('the built-in widgets seeded by migration 0035 match packages/sdk/builtins', () => {
  const sql = readFileSync(new URL('../../../apps/server/migrations/v1/0035_widget_format_v2.sql', import.meta.url), 'utf8')
  const seeded = [...sql.matchAll(/\$widget\$\n([\s\S]*?)\n\$widget\$/g)].map(match => JSON.parse(match[1]))
  assert.deepEqual(seeded, Object.values(builtins).map(widget => widget.package),
    'Regenerate it with node packages/sdk/builtins/seed-sql.ts while nothing is deployed; after that, seed changes in a new migration.')
})

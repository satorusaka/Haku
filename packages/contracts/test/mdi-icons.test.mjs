import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { isIconName } from '../src/icons.ts'
import { mdiIconTable } from '../src/mdi-icons.generated.ts'

test('the MDI table is current with the pinned packages and names only Material Symbols (HAK-301)', () => {
  execFileSync(process.execPath, [fileURLToPath(new URL('../scripts/build-mdi-icons.ts', import.meta.url)), '--check'])
  const entries = Object.entries(mdiIconTable)
  assert.ok(entries.length > 1500)
  for (const [from, to] of entries) assert.ok(isIconName(to), `${from} → ${to}`)
})

import assert from 'node:assert/strict'
import test from 'node:test'
import { buildBuiltins, builtinsFile } from '../../../dev/v3/build-builtins.mjs'
import { readFileSync } from 'node:fs'

test('the seeded v3 built-ins match their SDK sources (run node dev/v3/build-builtins.mjs after changing one)', async () => {
  assert.equal(readFileSync(builtinsFile, 'utf8'), await buildBuiltins())
})

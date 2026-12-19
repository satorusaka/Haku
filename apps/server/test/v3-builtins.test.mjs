import assert from 'node:assert/strict'
import test from 'node:test'
import { buildBuiltins, builtinsFile, checkBuiltinsFit } from '../../../dev/v3/build-builtins.mjs'
import { readFileSync } from 'node:fs'

test('the seeded v3 built-ins match their SDK sources (run node dev/v3/build-builtins.mjs after changing one)', async () => {
  assert.equal(readFileSync(builtinsFile, 'utf8'), await buildBuiltins())
})

// Fit is checked when the built-ins are built, never when a household publishes. Outside CI a machine without a
// Chromium skips it; in CI it must run. Range layouts check each range at its corners, so a run takes about 4 minutes.
test('every v3 built-in fits every size it offers, apart from the known findings in dev/v3/fit-baseline.json', { timeout: 600_000 }, async t => {
  let result
  try { result = await checkBuiltinsFit() } catch (error) {
    if (!process.env.CI && /Executable doesn't exist|chrome|browser/i.test(String(error?.message))) return t.skip('No Chromium to check fit with.')
    throw error
  }
  assert.deepEqual(result.fresh.map(result.describe), [], 'New fit findings: fix the layouts, or run node dev/v3/build-builtins.mjs --accept-fit after looking at them.')
})

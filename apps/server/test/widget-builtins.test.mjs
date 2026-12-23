import assert from 'node:assert/strict'
import test from 'node:test'
import { buildBuiltins, builtinsFile, checkBuiltinsFit } from '../../../dev/widgets/build-builtins.mjs'
import { readFileSync } from 'node:fs'

test('the seeded built-ins match their SDK sources (run node dev/widgets/build-builtins.mjs after changing one)', async () => {
  assert.equal(readFileSync(builtinsFile, 'utf8'), await buildBuiltins())
})

// Fit is checked when the built-ins are built, never when a household publishes. Outside CI a machine without a
// Chromium skips it; in CI it must run. Range layouts check each range at its corners, so a run takes a few minutes.
test('every built-in fits every size it offers, apart from the known findings in dev/widgets/fit-baseline.json', { timeout: 600_000 }, async t => {
  let result
  try { result = await checkBuiltinsFit() } catch (error) {
    if (!process.env.CI && /Executable doesn't exist|chrome|browser/i.test(String(error?.message))) return t.skip('No Chromium to check fit with.')
    throw error
  }
  assert.deepEqual(result.fresh.map(result.describe), [], 'New fit findings: fix the layouts, or run node dev/widgets/build-builtins.mjs --accept-fit after looking at them.')
})

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { sdkReleaseNotes } from '../scripts/release-notes.mjs'

test('the SDK’s version has notes of its own', () => {
  const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  assert.match(sdkReleaseNotes(version), /^- /m, `write "## ${version}" in packages/sdk/CHANGELOG.md`)
})

test('a version without notes can’t be released', () => {
  assert.throws(() => sdkReleaseNotes('99.0.0'), /no notes under "## 99\.0\.0"/)
  assert.throws(() => sdkReleaseNotes('next'), /Usage/)
})

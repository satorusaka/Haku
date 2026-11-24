import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')

for (const file of ['tokens.css', 'tokens.json']) {
  test(`@haku/tokens ${file} matches the generated handoff copy`, () => {
    assert.equal(
      read(`../${file}`), read(`../../../docs/design/handoff/${file}`),
      `packages/tokens/${file} has drifted. Run \`npm run tokens:sync\`; never edit token values by hand.`,
    )
  })
}

test('@haku/tokens has no runtime dependencies', () => {
  const pkg = JSON.parse(read('../package.json'))
  assert.equal(pkg.dependencies, undefined)
  assert.equal(pkg.peerDependencies, undefined)
})

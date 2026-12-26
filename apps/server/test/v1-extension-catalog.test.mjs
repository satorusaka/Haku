import assert from 'node:assert/strict'
import test from 'node:test'
import { gitHubClientId } from '../src/v1/modules/extensions/github-account.ts'
import { catalogRepository } from '../src/v1/modules/extensions/github.ts'

test('HAKU_EXTENSION_CATALOG falls back to the Haku catalog, and can be replaced or turned off (HAK-715)', () => {
  // Compose passes an unset setting as an empty string.
  for (const unset of [undefined, '', ' ']) assert.equal(catalogRepository(unset), 'satorusaka/haku-extension-catalog')
  assert.equal(catalogRepository('https://github.com/example/catalog'), 'example/catalog')
  assert.equal(catalogRepository(' Off '), undefined)
  assert.throws(() => catalogRepository('example/catalog'))
})

test('HAKU_GITHUB_CLIENT_ID falls back to Haku’s GitHub app, and can be replaced or turned off (HAK-715)', () => {
  for (const unset of [undefined, '', ' ']) assert.match(gitHubClientId(unset), /^Ov23li/)
  assert.equal(gitHubClientId(' own-app '), 'own-app')
  assert.equal(gitHubClientId('OFF'), undefined)
})

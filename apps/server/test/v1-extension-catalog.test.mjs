import assert from 'node:assert/strict'
import test from 'node:test'
import { catalogRepository } from '../src/v1/modules/extensions/github.ts'

test('HAKU_EXTENSION_CATALOG falls back to the Haku catalog, and can be replaced or turned off (HAK-715)', () => {
  // Compose passes an unset setting as an empty string.
  for (const unset of [undefined, '', ' ']) assert.equal(catalogRepository(unset), 'satorusaka/haku-extension-catalog')
  assert.equal(catalogRepository('https://github.com/example/catalog'), 'example/catalog')
  assert.equal(catalogRepository(' Off '), undefined)
  assert.throws(() => catalogRepository('example/catalog'))
})

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readV1History, readV1Migrations } from '../src/v1/schema.ts'

// The server checks the history every second, so it holds this for as long as it runs. The SQL is about 3 MB.
test('the history the server keeps names every migration without its SQL', async () => {
  const history = await readV1History()
  assert.deepEqual(history, (await readV1Migrations()).map(({ name, checksum }) => ({ name, checksum })))
})

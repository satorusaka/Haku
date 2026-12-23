import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createSecrets } from '../src/v1/secrets.ts'

const files = ['encryption/key', 'db-admin/password', 'db-migration/password', 'db-app/password']

async function folder(t) {
  const directory = await mkdtemp(join(tmpdir(), 'haku-secrets-'))
  t.after(() => rm(directory, { recursive: true }))
  return directory
}
const readAll = directory => Promise.all(files.map(file => readFile(join(directory, file), 'utf8')))

test('a new installation gets its own secrets, and the next start keeps them', async t => {
  const directory = await folder(t)
  assert.deepEqual((await createSecrets(directory)).toSorted(), files.toSorted())
  const [key, ...passwords] = await readAll(directory)
  assert.equal(Buffer.from(key, 'base64').length, 32)
  for (const password of passwords) assert.match(password, /^[0-9a-f]{64}\n$/)
  assert.equal(new Set(passwords).size, 3)
  assert.equal((await stat(directory)).mode & 0o777, 0o700)
  assert.equal((await stat(join(directory, files[0]))).mode & 0o777, 0o444)
  assert.deepEqual(await createSecrets(directory), [])
  assert.deepEqual(await readAll(directory), [key, ...passwords])
})

test('missing or empty secrets stop the start and nothing is replaced', async t => {
  for (const file of files) {
    const directory = await folder(t)
    await createSecrets(directory)
    await rename(join(directory, file), join(directory, 'kept'))
    await assert.rejects(createSecrets(directory), error => error.message.startsWith('Missing from the secrets folder: ' + file + '.'))
    await assert.rejects(stat(join(directory, file)), { code: 'ENOENT' })
    await writeFile(join(directory, file), '\n')
    await assert.rejects(createSecrets(directory), new RegExp('secrets/' + file + ' is empty'))
  }
})

test('a new server for a backup keeps the encryption key it is given', async t => {
  const directory = await folder(t)
  await mkdir(join(directory, 'encryption'))
  await writeFile(join(directory, 'encryption/key'), 'given\n')
  assert.deepEqual(await createSecrets(directory), files.slice(1))
  assert.equal((await readAll(directory))[0], 'given\n')
})

import assert from 'node:assert/strict'
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { V1StartupError } from '../src/v1/database.ts'
import { backUpBeforeUpdate, pruneUpdateBackups } from '../src/v1/update-backup.ts'

async function folder(t) {
  const directory = await mkdtemp(join(tmpdir(), 'haku-backups-'))
  t.after(() => rm(directory, { recursive: true }))
  return directory
}

test('a backup before an update gets its final name once it is whole', async t => {
  const directory = await folder(t)
  const name = await backUpBeforeUpdate(directory, async file => {
    assert.match(file, /\.part$/)
    await writeFile(file, 'data')
  }, new Date('2027-01-02T03:04:05.678Z'))
  assert.equal(name, 'haku-2027-01-02T030405Z-before-update.dump')
  assert.deepEqual(await readdir(directory), [name])
  assert.equal(await readFile(join(directory, name), 'utf8'), 'data')
  assert.equal((await stat(join(directory, name))).mode & 0o777, 0o600)
})

test('a failed backup stops the update, says why and leaves no file', async t => {
  const directory = await folder(t)
  await assert.rejects(backUpBeforeUpdate(directory, async () => { throw Object.assign(Error('Command failed'), { stderr: 'No space left\n' }) }),
    error => error instanceof V1StartupError && /Your data is unchanged\. No space left$/.test(error.message))
  assert.deepEqual(await readdir(directory), [])
  await assert.rejects(backUpBeforeUpdate(join(directory, 'missing'), async () => undefined), V1StartupError)
})

test('only the newest three automatic backups stay, and no other file goes', async t => {
  const directory = await folder(t)
  const mine = ['haku-2026-01-01T000000Z.dump', 'haku-2026-01-01T000000Z-before-restore.dump', 'notes-before-update.dump']
  const automatic = [1, 2, 3, 4, 5].map(day => `haku-2027-01-0${day}T000000Z-before-update.dump`)
  for (const name of [...mine, ...automatic]) await writeFile(join(directory, name), '')
  await pruneUpdateBackups(directory)
  assert.deepEqual((await readdir(directory)).sort(), [...mine, ...automatic.slice(2)].sort())
})

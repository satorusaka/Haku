// The .haku file (HAK-600): one gzipped JSON file holding a release, which a Haku server in Developer mode installs.
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { gunzipSync, gzipSync } from 'node:zlib'
import { ExtensionReleaseError } from '@haku/extension-host/release'
import { extensionFileMaxBytes, extensionFileName, packExtensionFile, readExtensionFile } from '@haku/extension-host/extension-file'
import { buildRelease } from '../src/release-files.ts'

const capability = { name: 'demo.meter.count.v1', report: { type: 'object', required: ['count'], properties: { count: { type: 'integer', minimum: 0, maximum: 9 } } }, actions: {} }

async function release(t, about = {}) {
  const folder = await mkdtemp(join(tmpdir(), 'haku-file-'))
  t.after(() => rm(folder, { recursive: true, force: true }))
  const icon = Buffer.alloc(33)
  icon.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  icon.write('IHDR', 12, 'latin1')
  icon.writeUInt32BE(512, 16)
  icon.writeUInt32BE(512, 20)
  await writeFile(join(folder, 'icon.png'), icon)
  return buildRelease(folder, { id: 'demo.meter', title: 'Metér ⚡', repository: 'demo/meter', version: '1.2.0', haku: '0.2.0', iconFile: 'icon.png', capabilities: [capability], ...about })
}
const contents = file => JSON.parse(gunzipSync(file).toString())
const zipped = value => gzipSync(typeof value === 'string' ? value : JSON.stringify(value))
const refusal = (code, message) => error => {
  assert.ok(error instanceof ExtensionReleaseError, String(error))
  assert.equal(error.code, code)
  if (message) assert.match(error.issues.map(issue => issue.message).join(' '), message)
  return true
}

test('a packed release reads back with the same files and digests', async t => {
  const built = await release(t)
  const file = packExtensionFile(built.files)
  const read = await readExtensionFile(file)
  assert.deepEqual(read.manifest, built.manifest)
  assert.deepEqual(read.capabilities, built.capabilities)
  assert.deepEqual(Buffer.from(read.iconFile), built.files.get('release/icon.png'))
  assert.deepEqual(packExtensionFile(built.files), file, 'The same release packs to the same bytes.')
  assert.equal(contents(file).files['haku-extension.json'], built.files.get('haku-extension.json').toString(), 'Text stays readable.')
  assert.equal(extensionFileName(built.manifest), 'meter-1.2.0.haku')
})

test('a file that is not a packed release is refused', async () => {
  for (const bytes of [Buffer.from('hello'), Buffer.alloc(0), zipped('not json'), zipped([]), zipped({ formatVersion: 1 }), zipped({ formatVersion: 1, files: {} })]) {
    await assert.rejects(readExtensionFile(bytes), refusal('INVALID_EXTENSION_FILE'))
  }
  await assert.rejects(readExtensionFile(zipped({ formatVersion: 2, files: { 'haku-extension.json': '{}' } })), refusal('INVALID_EXTENSION_FILE'))
})

test('a file must hold exactly what its manifest lists, unchanged', async t => {
  const packed = contents(packExtensionFile((await release(t)).files))
  const change = edit => { const copy = structuredClone(packed); edit(copy); return readExtensionFile(zipped(copy)) }
  const path = 'release/demo.meter.count.v1.capability.json'
  await change(() => {})
  await assert.rejects(change(file => { file.files['src/notes.md'] = 'mine' }), refusal('INVALID_EXTENSION_FILE', /src\/notes\.md/))
  await assert.rejects(change(file => { file.author = 'me' }), refusal('INVALID_EXTENSION_FILE'))
  await assert.rejects(change(file => { delete file.files[path] }), refusal('INVALID_EXTENSION_FILE', /capability\.json/))
  await assert.rejects(change(file => { file.files[path] += ' ' }), refusal('EXTENSION_ARTIFACT_MISMATCH'))
  await assert.rejects(change(file => { file.files['__proto__'] = 'x'; Object.defineProperty(file.files, '__proto__', { value: 'x', enumerable: true }) }), refusal('INVALID_EXTENSION_FILE'))
})

test('a file cannot unpack to more than the limit', async () => {
  const bomb = gzipSync(Buffer.alloc(extensionFileMaxBytes + 1, ' '))
  assert.ok(bomb.length < 100_000)
  await assert.rejects(readExtensionFile(bomb), refusal('INVALID_EXTENSION_FILE', /6 MB/))
  await assert.rejects(readExtensionFile(randomBytes(extensionFileMaxBytes + 1)), refusal('INVALID_EXTENSION_FILE', /6 MB/))
})

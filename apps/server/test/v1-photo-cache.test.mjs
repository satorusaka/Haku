// The photo cache on disk (HAK-543): bounded, least recently used first out, and safe to lose.
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import sharp from 'sharp'
import { createPhotoCache } from '../src/v1/modules/photos/cache.ts'
import { photoWidth, renderPhoto } from '../src/v1/modules/photos/render.ts'

async function folder(t) {
  const directory = await mkdtemp(join(tmpdir(), 'haku-photos-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  return directory
}
const bytes = (size, fill = 1) => Buffer.alloc(size, fill)

test('makes a photo once, however many displays ask at the same moment, and keeps it across a restart', async t => {
  const directory = await folder(t)
  const cache = createPhotoCache({ directory, maximumBytes: 1000 })
  let made = 0
  const make = async () => { made++; return bytes(10) }
  const [first, second] = await Promise.all([cache.get('a', make), cache.get('a', make)])
  assert.deepEqual([first, second, made], [bytes(10), bytes(10), 1])
  await cache.get('a', make)
  await createPhotoCache({ directory, maximumBytes: 1000 }).get('a', make)
  assert.equal(made, 1)
})

test('drops the least recently used first when full', async t => {
  const directory = await folder(t)
  const cache = createPhotoCache({ directory, maximumBytes: 25 })
  for (const key of ['a', 'b']) await cache.get(key, async () => bytes(10))
  await cache.get('a', async () => assert.fail('kept'))
  await cache.get('c', async () => bytes(10))
  assert.deepEqual((await readdir(directory)).sort(), ['a.webp', 'c.webp'])
})

test('a restart remembers what was used last, clears half-written files and leaves others alone', async t => {
  const directory = await folder(t)
  for (const [name, minutes] of [['old.webp', 30], ['new.webp', 1]]) {
    await writeFile(join(directory, name), bytes(10))
    const at = new Date(Date.now() - minutes * 60_000)
    await utimes(join(directory, name), at, at)
  }
  await writeFile(join(directory, 'half.webp.tmp'), bytes(10))
  await writeFile(join(directory, 'README'), 'mine')
  const cache = createPhotoCache({ directory, maximumBytes: 25 })
  await cache.get('next', async () => bytes(10))
  assert.deepEqual((await readdir(directory)).sort(), ['README', 'new.webp', 'next.webp'])
})

test('a photo that failed is asked for again, and a folder it can’t write to still shows photos', async t => {
  const directory = await folder(t)
  const cache = createPhotoCache({ directory, maximumBytes: 1000 })
  assert.equal(await cache.get('a', async () => undefined), undefined)
  assert.deepEqual(await cache.get('a', async () => bytes(5)), bytes(5))
  await mkdir(join(directory, 'file'))
  await writeFile(join(directory, 'file', 'x'), '')
  const problems = []
  const broken = createPhotoCache({ directory: join(directory, 'file', 'x'), maximumBytes: 1000, onProblem: () => problems.push(1) })
  assert.deepEqual(await broken.get('a', async () => bytes(5)), bytes(5))
  assert.deepEqual(await broken.get('b', async () => bytes(6)), bytes(6))
  assert.equal(problems.length, 1, 'said once')
})

test('a photo is made at the smallest step that covers the crop', () => {
  assert.equal(photoWidth({ width: 4000, height: 3000 }, { width: 800, height: 480 }), 1280)
  // A portrait screen crops a landscape photo's sides, so it needs a wider copy than the screen.
  assert.equal(photoWidth({ width: 4000, height: 2000 }, { width: 800, height: 1280 }), 2560)
  assert.equal(photoWidth({ width: 9000, height: 6000 }, { width: 5000, height: 5000 }), 3840)
})

test('a photo is turned upright, loses its metadata and is never enlarged', async () => {
  const source = await sharp({ create: { width: 900, height: 600, channels: 3, background: '#3366aa' } })
    .withMetadata({ orientation: 6, exif: { IFD0: { ImageDescription: 'secret location' } } }).jpeg().toBuffer()
  const made = await sharp(await renderPhoto(source, 1280)).metadata()
  assert.deepEqual([made.format, made.width, made.height, made.exif], ['webp', 600, 900, undefined])
  assert.equal((await sharp(await renderPhoto(source, 320)).metadata()).width, 320)
  assert.equal(await renderPhoto(Buffer.from('not an image'), 1280), undefined)
})

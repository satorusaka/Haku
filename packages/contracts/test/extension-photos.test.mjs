import assert from 'node:assert/strict'
import { test } from 'node:test'
import { photoPickSchema, sourcePhotoSchema, v1ExtensionRuntimeSchema } from '../src/index.ts'

const runtime = photos => v1ExtensionRuntimeSchema.safeParse({ module: { path: 'release/runtime.js', sha256: 'a'.repeat(64) }, photos })
test('a runtime declares the picks it understands, each once', () => {
  assert.deepEqual(runtime({ picks: ['album', 'photo'] }).data.photos, { picks: ['album', 'photo'], search: false })
  for (const picks of [[], ['album', 'album'], ['My Album']]) assert.equal(runtime({ picks }).success, false)
})
test('a pick names a kind, and one thing of that kind when there are several', () => {
  assert.ok(photoPickSchema.safeParse({ kind: 'favourites' }).success)
  assert.equal(photoPickSchema.safeParse({ kind: 'album', id: '' }).success, false)
})
test('a photo has a size, and an image from a URL with optional headers', () => {
  const photo = { id: 'a', width: 40, height: 30, image: 'https://photos.example.com/a' }
  assert.ok(sourcePhotoSchema.safeParse(photo).success)
  assert.ok(sourcePhotoSchema.safeParse({ ...photo, image: { url: photo.image, headers: { 'x-api-key': 'k' } }, focus: { x: 0.5, y: 0 }, takenAt: '2024-07-02T10:00:00Z' }).success)
  for (const change of [{ width: 0 }, { image: undefined }, { focus: { x: 2, y: 0 } }, { image: 'file:///etc/passwd' }]) assert.equal(sourcePhotoSchema.safeParse({ ...photo, ...change }).success, false)
})

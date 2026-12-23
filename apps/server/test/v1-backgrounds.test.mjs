import assert from 'node:assert/strict'
import { v1ConfigurationSchema } from '@haku/contracts'
import { randomBytes } from 'node:crypto'
import { test } from 'node:test'
import pg from 'pg'
import sharp from 'sharp'
import { createV1App } from '../src/v1/app.ts'
import { acquireV1Database } from '../src/v1/database.ts'
import { blurRendition, pruneUnusedImages, renderImage } from '../src/v1/modules/backgrounds/images.ts'
import { digestToken, opaqueToken } from '../src/v1/modules/identity/sessions.ts'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { dropTestDatabase } from '../test-support/database.mjs'
import { pairDisplay } from '../test-support/pairing.mjs'

const database = process.env.HAKU_V1_TEST_DATABASE_URL
const origin = 'https://haku.test'
const password = 'test-backgrounds-password'

// A photo taken in portrait, stored landscape with EXIF orientation 6 and a GPS-like comment that must not survive.
const photo = () => sharp({ create: { width: 3000, height: 2000, channels: 3, background: '#3366aa' } })
  .withMetadata({ orientation: 6, exif: { IFD0: { ImageDescription: 'secret location' } } }).jpeg().toBuffer()

test('uploads keep only WebP renditions, turned upright and without metadata', async () => {
  const rendered = await renderImage(await photo())
  assert.deepEqual([rendered.width, rendered.height], [2000, 3000])
  assert.deepEqual(rendered.renditions.map(item => item.width), [640, 1280, 1920, 2000])
  for (const rendition of rendered.renditions) {
    const meta = await sharp(rendition.data).metadata()
    assert.equal(meta.format, 'webp')
    assert.equal(meta.width, rendition.width)
    assert.equal(meta.exif, undefined)
    assert.ok(!rendition.data.includes(Buffer.from('secret location')))
  }
  const small = await renderImage(await sharp({ create: { width: 300, height: 200, channels: 3, background: '#000' } }).png().toBuffer())
  // Small images are never enlarged: one rendition at the image's own size.
  assert.deepEqual(small.renditions.map(item => [item.width, item.height]), [[300, 200]])
  assert.equal((await sharp(small.renditions[0].data).metadata()).width, 300)
  await assert.rejects(renderImage(Buffer.from('not an image')), { code: 'INVALID_IMAGE' })
  await assert.rejects(renderImage(await sharp({ create: { width: 10, height: 10, channels: 3, background: '#000' } }).gif().toBuffer()), { code: 'INVALID_IMAGE' })
})

test('a blurred background is made small, since its blur keeps no fine detail', async () => {
  const [rendition] = (await renderImage(await sharp({ create: { width: 1920, height: 1080, channels: 3, background: '#224466' } }).png().toBuffer())).renditions.slice(-1)
  assert.equal(await blurRendition(rendition.data, 0), rendition.data)
  // At 100 the blur is 4% of the width (77 px at 1920), so the copy is made where it spans 8 px: 200 px wide.
  const strong = await sharp(await blurRendition(rendition.data, 100)).metadata()
  assert.deepEqual([strong.format, strong.width, strong.height], ['webp', 200, 112])
  // A lighter blur keeps more pixels, never more than the rendition's.
  assert.equal((await sharp(await blurRendition(rendition.data, 25)).metadata()).width, 800)
  assert.equal((await sharp(await blurRendition(rendition.data, 5)).metadata()).width, 1920)
})

test('background images are shared by the household and shown only through published revisions', { skip: !database }, async t => {
  const suffix = randomBytes(8).toString('hex')
  const name = `haku_backgrounds_${suffix}`
  const role = `haku_backgrounds_serve_${suffix}`
  const rolePassword = randomBytes(24).toString('hex')
  const admin = new pg.Client({ connectionString: database })
  await admin.connect()
  let pool
  let app
  t.after(async () => {
    try {
      await app?.close()
      await pool?.end()
      await dropTestDatabase(admin, name, role)
    } finally { await admin.end() }
  })
  await admin.query(`CREATE DATABASE ${name}`)
  await admin.query(`CREATE ROLE ${role} LOGIN PASSWORD '${rolePassword}'`)
  const url = new URL(database)
  url.pathname = '/' + name
  const migration = await acquireV1Database(url.href, 'migrate', () => {})
  try { await migrateV1Schema(migration.client, await readV1Migrations(), role) }
  finally { await migration.close() }
  url.username = role
  url.password = rolePassword
  pool = new pg.Pool({ connectionString: url.href })
  const code = opaqueToken()
  app = createV1App(() => true, false, { pool, origin, cursorKey: randomBytes(32), setup: { digest: digestToken(code), expiresAt: Date.now() + 600_000 } })

  let ownerCookie
  async function call(method, path, payload, status = 200, cookie = ownerCookie) {
    const response = await app.inject({ method, url: '/api/v1' + path, payload, headers: { origin, 'x-haku-widget-format': '1', ...(cookie ? { cookie } : {}) } })
    assert.equal(response.statusCode, status, method + ' ' + path + ' ' + response.body)
    return response
  }
  const body = async (...args) => (await call(...args)).json()
  const cookie = response => response.headers['set-cookie'].split(';')[0]
  ownerCookie = cookie(await call('POST', '/auth/bootstrap', { code, username: 'Owner', password }, 201))
  const spaceId = (await body('GET', '/spaces')).items[0].id
  const invite = await body('POST', '/invitations', { spaceIds: [spaceId] }, 201)
  const editor = cookie(await call('POST', '/auth/invitations/redeem', { code: invite.code, username: 'Editor', password }, 201, ''))
  const upload = (buffer, type, label = 'Garden', status = 201, session = editor) => app.inject({
    method: 'POST', url: '/api/v1/background-images?label=' + encodeURIComponent(label), payload: buffer,
    headers: { origin, 'x-haku-widget-format': '1', cookie: session, 'content-type': type },
  }).then(response => { assert.equal(response.statusCode, status, response.body); return response.json() })

  const image = await upload(await photo(), 'image/jpeg')
  assert.deepEqual([image.width, image.height, image.renditions], [2000, 3000, [640, 1280, 1920, 2000]])
  assert.equal((await upload(Buffer.from('nope'), 'image/png', 'Broken', 422)).code, 'INVALID_IMAGE')
  assert.equal((await upload(Buffer.from('<svg/>'), 'image/svg+xml', 'Vector', 415)).code, 'UNSUPPORTED_CONTENT_TYPE')
  assert.equal((await body('GET', '/background-images')).items[0].id, image.id)
  assert.equal((await body('GET', '/background-images/usage', undefined, 200, editor)).count, 1)
  const studioRendition = await call('GET', `/background-images/${image.id}/renditions/1280`, undefined, 200, editor)
  assert.equal(studioRendition.headers['content-type'], 'image/webp')
  assert.match(studioRendition.headers['cache-control'], /immutable/)
  // A screen the image is too small for gets the largest rendition.
  const fallback = await call('GET', `/background-images/${image.id}/renditions/2560`, undefined, 200, editor)
  assert.equal((await sharp(fallback.rawPayload).metadata()).width, 2000)
  // The height counts too: 1280 × 1920 doesn't cover 1000 × 2000, so cropping to fill needs the 1920 one.
  const tall = await call('GET', `/background-images/${image.id}/renditions/1000?height=2000`, undefined, 200, editor)
  assert.equal((await sharp(tall.rawPayload).metadata()).width, 1920)
  await call('GET', `/background-images/${image.id}/renditions/1000?height=-1`, undefined, 400, editor)
  // A blurred background comes made by the server, at the size its blur needs.
  const blurred = await call('GET', `/background-images/${image.id}/renditions/1280?blur=50`, undefined, 200, editor)
  assert.equal(blurred.headers['content-type'], 'image/webp')
  assert.ok((await sharp(blurred.rawPayload).metadata()).width < 1280)
  await call('GET', `/background-images/${image.id}/renditions/1280?blur=7`, undefined, 400, editor)

  // A page shows the image; the display may load it only once that revision is published.
  const display = await body('POST', '/spaces/' + spaceId + '/displays', { screen: { widthCssPx: 800, heightCssPx: 480 }, name: 'Kitchen' }, 201)
  const displayPath = '/displays/' + display.id
  const draft = await body('GET', displayPath + '/draft', undefined, 200, editor)
  draft.configuration.pages[0].background = { type: 'image', imageId: image.id, fit: 'fill', focus: { x: 0.5, y: 0.3 }, dim: 20 }
  draft.configuration.pages[0].appearance = { surface: 'glass' }
  assert.ok(v1ConfigurationSchema.safeParse(draft.configuration).success)
  await call('PUT', displayPath + '/draft', { expectedVersion: 0, configuration: draft.configuration }, 200, editor)
  const pairing = cookie(await pairDisplay(app, { origin, ownerCookie, displayId: display.id }))
  const runtimePath = `/runtime/background-images/${image.id}/renditions/640`
  await call('GET', runtimePath, undefined, 404, pairing)
  assert.equal((await body('DELETE', '/background-images/' + image.id, undefined, 409, editor)).code, 'IMAGE_IN_USE')
  await call('POST', displayPath + '/publications', { expectedVersion: 1, expectedRevisionId: null }, 201, editor)
  const runtimeRendition = await call('GET', runtimePath, undefined, 200, pairing)
  assert.equal((await sharp(runtimeRendition.rawPayload).metadata()).width, 640)
  assert.ok((await sharp((await call('GET', runtimePath + '?blur=100', undefined, 200, pairing)).rawPayload).metadata()).width < 640)
  await call('GET', runtimePath, undefined, 401, editor)

  // A draft can't publish an image that was removed.
  const other = await upload(await photo(), 'image/jpeg', 'Spare')
  const next = await body('GET', displayPath + '/draft', undefined, 200, editor)
  next.configuration.pages[0].background = { type: 'image', imageId: other.id, fit: 'fit', focus: { x: 0.5, y: 0.5 }, dim: 0 }
  await call('PUT', displayPath + '/draft', { expectedVersion: next.version, configuration: next.configuration }, 200, editor)
  next.configuration.pages[0].background = null
  // Deleting is still refused while the active revision shows the first image, even after the draft moves on.
  await call('PUT', displayPath + '/draft', { expectedVersion: next.version + 1, configuration: next.configuration }, 200, editor)
  assert.equal((await body('DELETE', '/background-images/' + image.id, undefined, 409, editor)).code, 'IMAGE_IN_USE')
  await call('DELETE', '/background-images/' + other.id, undefined, 204, editor)
  next.configuration.pages[0].background = { type: 'image', imageId: other.id, fit: 'fit', focus: { x: 0.5, y: 0.5 }, dim: 0 }
  await call('PUT', displayPath + '/draft', { expectedVersion: next.version + 2, configuration: next.configuration }, 200, editor)
  const refused = await body('POST', displayPath + '/publications', { expectedVersion: next.version + 3, expectedRevisionId: (await body('GET', displayPath)).activeRevisionId }, 422, editor)
  assert.deepEqual(refused.issues.map(issue => [issue.path, issue.code]), [['/configuration/pages/0/background', 'IMAGE_MISSING']])

  // The display-wide background is a setting: the display may load its image at once, without publishing.
  const wide = await upload(await photo(), 'image/jpeg', 'Wide')
  const widePath = `/runtime/background-images/${wide.id}/renditions/640`
  await call('GET', widePath, undefined, 404, pairing)
  const settings = await body('GET', displayPath + '/settings', undefined, 200, editor)
  assert.equal(settings.settings.background, null)
  const background = { type: 'image', imageId: wide.id, fit: 'fill', focus: { x: 0.5, y: 0.5 }, dim: 0, blur: 30 }
  const saved = await body('PUT', displayPath + '/settings', { expectedVersion: settings.version, settings: { ...settings.settings, background } }, 200, editor)
  assert.deepEqual(saved.settings.background, background)
  await call('GET', widePath, undefined, 200, pairing)
  assert.equal((await body('DELETE', '/background-images/' + wide.id, undefined, 409, editor)).code, 'IMAGE_IN_USE')
  const gone = { ...background, imageId: other.id }
  const missing = await body('PUT', displayPath + '/settings', { expectedVersion: saved.version, settings: { ...saved.settings, background: gone } }, 422, editor)
  assert.deepEqual(missing.issues.map(issue => [issue.path, issue.code]), [['/settings/background/imageId', 'IMAGE_MISSING']])

  // Maintenance removes old images nothing refers to, and keeps ones a revision shows.
  const unused = await upload(await photo(), 'image/jpeg', 'Old')
  // Age the upload directly, as the migration role.
  const owned = new pg.Client({ connectionString: Object.assign(new URL(database), { pathname: '/' + name }).href })
  await owned.connect()
  try { await owned.query(`UPDATE haku_v1.background_images SET uploaded_at = now() - interval '31 days'`) } finally { await owned.end() }
  await pruneUnusedImages(pool)
  const remaining = (await body('GET', '/background-images')).items.map(item => item.id)
  assert.ok(remaining.includes(image.id))
  // A display background keeps its image too.
  assert.ok(remaining.includes(wide.id))
  assert.ok(!remaining.includes(unused.id))
  const audit = (await body('GET', '/owner/audit')).items.map(item => item.action)
  assert.ok(audit.includes('background.upload') && audit.includes('background.delete'))
})

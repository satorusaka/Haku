// A Haku update can leave an installed extension with widgets it no longer draws (HAK-713). The server finds them when it
// starts, updates such an extension right away where automatic updates are on, and otherwise tells the Owner.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { markOutdatedExtensions } from '../src/v1/modules/extensions/outdated.ts'
import { inQuietWindow } from '../src/v1/modules/extensions/updates.ts'
import { options, release, repository, server } from '../test-support/unpublished-extensions.mjs'

/** An installed extension whose widget uses a format this Haku no longer has, as after a Haku update. */
async function outdated(t, install) {
  const made = await server(t)
  const { github, call, list, pool, migrate } = made
  github.publish('1.0.0')
  const extension = await install(made)
  const age = () => migrate(`UPDATE haku_v1.widget_versions SET artifact = jsonb_set(artifact, '{layouts,0,root,children,1,format}', '"elapsed"')`)
  // Outside 3 to 5 AM, so nothing here applies because of the usual window.
  await call('PUT', '/household/location', { label: 'Home', latitude: 1, longitude: 1,
    timeZone: ['Asia/Singapore', 'Europe/London'].find(zone => !inQuietWindow(Date.now(), zone)) })
  const state = async () => (await list())[0]
  const tray = async () => (await call('GET', '/notifications')).items.filter(item => item.kind.startsWith('extension'))
  const rule = policy => call('PUT', `/extensions/installed/${extension.id}/update-policy`, { policy })
  return { ...made, extension, age, state, tray, rule, start: () => markOutdatedExtensions(pool) }
}
const published = ({ installPublished }) => installPublished('1.0.0')

test('an extension this Haku can draw is left alone, and its update waits as usual', options, async t => {
  const { github, state, tray, rule, start, updates } = await outdated(t, published)
  await rule('automatic')
  github.publish('1.0.1')
  await start()
  await updates.tick()
  const { activeVersion, update } = await state()
  assert.deepEqual([activeVersion, update.outdated, update.candidate.version], ['1.0.0', false, '1.0.1'])
  assert.ok(update.candidate.appliesAfter)
  assert.deepEqual(await tray(), [])
})

test('an extension this Haku can no longer draw updates right away, with the displays that show it', options, async t => {
  const { github, call, extension, age, state, tray, rule, start, updates, rows } = await outdated(t, published)
  const spaceId = (await call('GET', '/spaces')).items[0].id
  const { id } = await call('POST', `/spaces/${spaceId}/displays`, { screen: { widthCssPx: 800, heightCssPx: 480 }, name: 'Kitchen' }, 201)
  const { configuration } = await call('GET', `/displays/${id}/draft`)
  const instanceId = randomUUID()
  const definitionId = (await call('GET', '/widgets?limit=1000')).items.find(item => item.key === 'example.buses.next').id
  configuration.pages[0].widgets.push({ id: instanceId, definitionId, settings: {}, bindings: {} })
  configuration.pages[0].layouts.landscape.placements.push({ instanceId, col: 0, row: 0, cols: 4, rows: 2 })
  await call('PUT', `/displays/${id}/draft`, { expectedVersion: 0, configuration })
  await call('POST', `/displays/${id}/publications`, { expectedVersion: 1, expectedRevisionId: null }, 201)

  await rule('automatic')
  // It looked a moment ago, so its daily check isn't due.
  await updates.tick()
  await age()
  github.publish('1.0.1')
  await start()
  assert.equal((await state()).update.outdated, true)
  assert.deepEqual(await tray(), [], 'It is about to update by itself.')
  await updates.tick()
  const { activeVersion, update } = await state()
  assert.deepEqual([activeVersion, update.outdated, update.candidate, update.lastEvent.from], ['1.0.1', false, null, '1.0.0'])
  assert.equal(update.watchUntil, null, 'There is no working version to go back to.')
  assert.deepEqual((await tray()).map(item => item.kind), ['extensionUpdated'])
  const pinned = await rows(`SELECT version.release FROM haku_v1.display_revision_widgets AS widget JOIN haku_v1.displays AS display
    ON display.id = widget.display_id AND display.active_revision_id = widget.revision_id JOIN haku_v1.widget_versions AS version ON version.id = widget.version_id`)
  assert.deepEqual(pinned, [{ release: '1.0.1' }])
  await start()
  assert.equal((await state()).update.outdated, false)
  assert.equal(extension.repository, repository)
})

test('an update that the Haku before refused is tried again', options, async t => {
  const { github, age, state, rule, start, updates, migrate } = await outdated(t, published)
  await rule('automatic')
  github.publish('1.0.1')
  await updates.tick()
  await migrate("UPDATE haku_v1.extensions SET candidate_waiting = 'refused'")
  await age()
  await start()
  await updates.tick()
  assert.equal((await state()).activeVersion, '1.0.1')
})

test('the Owner hears about one that can’t update by itself', options, async t => {
  const { github, age, state, tray, rule, start, updates } = await outdated(t, published)
  await age()
  await start()
  // The rule is Notify me, for an extension from the Owner's own repository.
  const said = async () => (await tray()).map(item => [item.kind, item.version])
  assert.deepEqual(await said(), [['extensionOutdated', '1.0.0']])
  github.publish('1.0.1')
  await updates.tick()
  assert.deepEqual([(await state()).activeVersion, (await state()).update.candidate.version], ['1.0.0', '1.0.1'])
  assert.deepEqual(await said(), [['extensionOutdated', '1.0.0']], 'One notice, not another for the update.')
  // A release that adds features still waits for the Owner, whatever the rule.
  await rule('automatic')
  github.publish('1.1.0')
  await start()
  await updates.tick()
  assert.deepEqual([(await state()).activeVersion, (await state()).update.candidate.waiting], ['1.0.0', 'minor'])
  assert.deepEqual((await tray()).map(item => item.kind).sort(), ['extensionOutdated', 'extensionUpdateAvailable'])
})

test('without a newer release the Owner hears that it needs one, and a check that failed is tried again soon', options, async t => {
  const { github, age, state, tray, rule, start, updates, rows } = await outdated(t, published)
  await rule('automatic')
  await age()
  await start()
  github.fail = true
  await updates.tick()
  const [{ minutes }] = await rows('SELECT extract(epoch FROM next_check_at - checked_at)::int / 60 AS minutes FROM haku_v1.extensions')
  assert.equal(minutes, 15)
  github.fail = false
  await start()
  await updates.tick()
  assert.equal((await state()).update.candidate, null)
  assert.deepEqual((await tray()).map(item => item.kind), ['extensionOutdated'])
})

test('a test build stays until the Owner replaces it, and the Owner hears that it no longer works', options, async t => {
  const { github, age, state, tray, start, updates } = await outdated(t, async ({ developer, upload }) => {
    await developer()
    return (await upload(release())).extension
  })
  await age()
  github.publish('1.0.1')
  await start()
  await updates.tick()
  const { activeVersion, testBuild, update } = await state()
  assert.deepEqual([activeVersion, Boolean(testBuild), update.outdated], ['1.0.0', true, true])
  assert.deepEqual((await tray()).map(item => item.kind), ['extensionOutdated'])
})

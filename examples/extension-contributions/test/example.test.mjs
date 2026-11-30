import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtemp, readdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import WebSocket from 'ws'
import { v2CapabilityRegistry, v2StandardCapabilities } from '@haku/contracts'
import { validateExtensionRelease } from '../../../apps/server/src/v1/modules/extensions/release.ts'
import { createAdapterIngress } from '../../../apps/server/src/v1/modules/integrations/adapter-ingress.ts'
import { startAdapter } from '../adapter.mjs'
import { buildRelease } from '../build-release.mjs'

const release = fileURLToPath(new URL('../release/', import.meta.url))

test('the committed release is what the SDK builds from the TypeScript source, and Haku accepts it', async () => {
  const built = await buildRelease(await mkdtemp(join(tmpdir(), 'haku-contrib-')))
  const files = (await readdir(release)).sort()
  assert.deepEqual((await readdir(built)).sort(), files)
  for (const file of files) assert.equal(await readFile(join(built, file), 'utf8'), await readFile(join(release, file), 'utf8'), `${file} is out of date: run build-release.mjs`)
  const manifest = await readFile(join(release, 'haku-extension.json'))
  const { repository, version } = JSON.parse(manifest)
  const validated = await validateExtensionRelease(manifest, repository, version, path => readFile(join(release, path)))
  assert.equal(validated.manifest.id, 'example.contributions')
})

test('the offline adapter serves valid calendars and answers refresh', async t => {
  const definition = JSON.parse(await readFile(join(release, 'example.contributions.calendar.v1.capability.json'), 'utf8'))
  const token = randomUUID()
  const adapter = await startAdapter({ token, providerInstanceId: randomUUID(), port: 0, host: '127.0.0.1' })
  t.after(() => adapter.close())
  const generation = randomUUID()
  let rejected = 0
  const ingress = createAdapterIngress(generation, { ...v2CapabilityRegistry([definition]), ...v2StandardCapabilities }, count => { rejected += count })
  const socket = new WebSocket(`ws://127.0.0.1:${adapter.port}/adapter`, 'haku.adapter.v1', { headers: { authorization: 'Bearer ' + token } })
  t.after(() => socket.terminate())
  const updates = []
  const waiting = []
  socket.on('message', data => {
    const update = ingress.accept(new Uint8Array(data))
    if (update) updates.push(update)
    for (const wait of [...waiting]) wait()
  })
  const until = predicate => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('The adapter did not answer.')), 2000)
    const check = () => {
      const found = updates.find(predicate)
      if (!found) return
      clearTimeout(timer)
      waiting.splice(waiting.indexOf(check), 1)
      resolve(found)
    }
    waiting.push(check)
    check()
  })
  let seq = 0
  const send = body => socket.send(JSON.stringify({ v: 1, generation, seq: ++seq, ...body }))
  await new Promise(resolve => socket.once('open', resolve))
  send({ type: 'hello', integrationId: randomUUID(), supportedMajors: [1] })

  assert.deepEqual((await until(update => update.type === 'ready')).capabilities, [definition.name])
  assert.deepEqual((await until(update => update.type === 'catalog.complete')).resources.map(resource => resource.key), ['octocat', 'hubot'])
  const baseline = await until(update => update.type === 'observations')
  assert.equal(baseline.observations.length, 2)
  const before = baseline.observations[0].value
  assert.equal(before.days.length, 371)
  assert.equal(before.total, before.days.reduce((sum, item) => sum + item.count, 0))

  const expiresAt = new Date(Date.now() + 10_000).toISOString()
  const refresh = randomUUID()
  send({ type: 'invoke', invocationId: refresh, key: 'octocat', capability: definition.name, action: 'refresh', args: {}, expiresAt })
  assert.equal((await until(update => update.type === 'result' && update.invocationId === refresh)).outcome, 'accepted')
  const refreshed = updates.filter(update => update.type === 'observations' && !update.baseline).at(-1)
  assert.equal(refreshed.observations[0].key, 'octocat')
  assert.notDeepEqual(refreshed.observations[0].value.days, before.days)
  const unknown = randomUUID()
  send({ type: 'invoke', invocationId: unknown, key: 'octocat', capability: definition.name, action: 'setRange', args: { weeks: 4 }, expiresAt })
  assert.equal((await until(update => update.type === 'result' && update.invocationId === unknown)).outcome, 'declined')
  assert.equal(rejected, 0, 'every report matches the capability schema')
})

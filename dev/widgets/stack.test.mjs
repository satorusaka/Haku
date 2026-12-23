import test from 'node:test'
import assert from 'node:assert/strict'
import { plan, checkEnvironment, checkSecrets, checkPorts, composeArgs } from './stack.mjs'

test('the generated local stack cannot select production mounts, ports, images or browser namespaces', () => {
  const a = plan('a'.repeat(24), '/private/clone/dev/widgets', 46331)
  const b = plan('b'.repeat(24), '/private/clone/dev/widgets', 46431)
  assert.notEqual(a.compose.name, b.compose.name)
  assert.notEqual(a.directory, b.directory)
  for (const key in a.browser) assert.notDeepEqual(a.browser[key], b.browser[key])
  assert.deepEqual(Object.keys(a.compose.services), ['db'])
  assert.deepEqual(a.compose.networks, { private: { internal: true } })
  assert.deepEqual(a.compose.volumes, { pgdata: {} })
  const db = a.compose.services.db
  assert.match(db.image, /^postgres:18.*@sha256:[a-f0-9]{64}$/)
  assert.equal(db.ports, undefined)
  assert.equal(db.volumes[0].source, 'pgdata')
  assert.equal(db.volumes[1].read_only, true)
  assert.ok(Object.values(a.compose.secrets).every(secret => secret.file.startsWith(a.directory + '/')))
  assert.throws(() => plan('../live', '/clone', 46331))
  assert.throws(() => plan('a'.repeat(24), '/clone', 3000))
  assert.throws(() => composeArgs(a.compose.name, 'down'))
  assert.deepEqual(composeArgs(a.compose.name, 'stop').slice(-2), ['stop', 'db'])
})

test('refuse inherited configuration and occupied browser ports without probing an installation', async () => {
  for (const key of ['DATABASE_URL', 'PGHOST', 'HAKU_DB_NAME', 'HAKU_IMAGE', 'HAKU_ORIGIN',
    'HAKU_SECRET_FILE', 'COMPOSE_FILE', 'COMPOSE_PROJECT_NAME', 'DOCKER_HOST']) {
    assert.throws(() => checkEnvironment({ [key]: 'synthetic-sentinel' }), /Refusing inherited/)
  }
  assert.throws(() => checkSecrets(Array(3).fill('b'.repeat(64))))
  const probe = async port => { if (port === 46332) throw Error('occupied sentinel') }
  await assert.rejects(checkPorts([46331, 46332], probe), /occupied sentinel/)
  await checkPorts([46431, 46432], probe)
})

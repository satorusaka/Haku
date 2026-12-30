import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'

const origin = process.env.HAKU_ORIGIN
const step = 100

export async function until(label, check, timeout = 10000) {
  const end = performance.now() + timeout
  while (performance.now() < end) {
    const match = await check()
    if (match) return match
    await sleep(step)
  }
  throw new Error('Timed out waiting for ' + label)
}

export async function api(path, { method = 'GET', body, status = 200, cookie, headers = {} } = {}) {
  const response = await fetch(origin + '/api/v1' + path, {
    method, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(6500),
    headers: {
      origin, 'x-haku-widget-format': '1', ...(cookie ? { cookie } : {}), ...headers,
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
  })
  assert.equal(response.status, status, method + ' ' + path + ' returned HTTP ' + response.status)
  const session = response.headers.get('set-cookie')?.split(';')[0]
  return { result: status === 204 ? null : await response.json(), session }
}

export async function providerFixture(path, method = 'GET') {
  const response = await fetch(process.env.HAKU_WORKLOAD_PROVIDER + '/fixture/' + path, {
    method, headers: { authorization: 'Bearer ' + process.env.HAKU_WORKLOAD_TOKEN }, signal: AbortSignal.timeout(1000),
  })
  assert.ok(response.ok, 'The workload provider fixture must be healthy.')
  return method === 'GET' ? response.json() : null
}

const write = (method, body, status) => ({ method, body, status })

export async function seed() {
  const password = randomBytes(24).toString('hex')
  const login = await api('/auth/bootstrap', write('POST', {
    code: process.env.HAKU_WORKLOAD_SETUP_CODE, username: 'workload-owner', password,
  }, 201))
  const owner = async (path, options) => (await api(path, { cookie: login.session, ...options })).result
  const { items: [{ id: spaceId }] } = await owner('/spaces')
  const { items: definitions } = await owner('/widgets?limit=1000')
  const light = definitions.find(item => item.key === 'haku.light')
  assert.ok(light, 'The built-in light must be present.')

  const { items: providers } = await owner('/integration-providers')
  const { extensionId } = providers.find(item => item.title === 'Home Assistant')

  const integrations = []
  const catalogs = []
  for (let index = 0; index < 5; index++) {
    const integration = await owner('/integrations', write('POST', {
      name: 'Workload provider ' + index, kind: 'extension', extensionId,
      endpoint: 'http://workload-provider:' + (8081 + index), credential: process.env.HAKU_WORKLOAD_TOKEN,
      allowDeviceControl: false,
    }, 201))
    const catalog = await until('a full fixture catalog', async () => {
      const { items, nextCursor } = await owner('/integrations/' + integration.id + '/resources?limit=100')
      assert.equal(nextCursor, null)
      return items.length === 100 && items
    })
    integrations.push(integration.id)
    catalogs.push(catalog.sort((left, right) => left.label.localeCompare(right.label)))
  }
  async function configure(name, resources) {
    const display = await owner('/spaces/' + spaceId + '/displays', write('POST', { screen: { widthCssPx: 800, heightCssPx: 480 }, name }, 201))
    const path = '/displays/' + display.id
    const draft = await owner(path + '/draft')
    const configuration = draft.configuration
    const page = configuration.pages[0]
    // The grid generated for 1920 × 1080 at 100% (ADR-028): 25 × 14, 12 px padding and 8 px gaps.
    configuration.profiles.landscape = {
      cols: 25, rows: 14, widthCssPx: 1920, heightCssPx: 1080, paddingCssPx: 12, gapCssPx: 8, zoom: 100,
    }
    for (const [index, resource] of resources.entries()) {
      const instanceId = randomUUID()
      page.widgets.push({ id: instanceId, definitionId: light.id, bindings: { device: resource.id }, settings: { label: resource.label } })
      page.layouts.landscape.placements.push({ instanceId, col: index % 10 * 2, row: Math.floor(index / 10) * 2, cols: 2, rows: 2 })
    }
    const saved = await owner(path + '/draft', write('PUT', { expectedVersion: draft.version, configuration }))
    return { id: display.id, path, configuration, version: saved.version, revision: null }
  }

  async function publish(display) {
    const result = await owner(display.path + '/publications', write('POST', {
      expectedVersion: display.version, expectedRevisionId: display.revision,
    }, 201))
    display.revision = result.id
  }

  async function pair(display) {
    // Device-first pairing (HAK-405): the screen asks, the Owner approves its code, the screen claims.
    const { result: asked } = await api('/display-requests', write('POST', { screen: { widthCssPx: 1600, heightCssPx: 960, devicePixelRatio: 1 } }, 201))
    await owner('/display-requests/approve', write('POST', { code: asked.code, target: { kind: 'existing', displayId: display.id } }))
    const { result, session } = await api('/display-requests/current/claim', { method: 'POST', status: 201, headers: { 'x-haku-display-request': asked.secret } })
    assert.equal(result.activeRevisionId, display.revision)
    display.cookie = session
  }

  const displays = []
  for (const [provider, resources] of catalogs.entries()) {
    for (let index = 0; index < 2; index++) {
      const display = await configure('Workload display ' + (provider * 2 + index), resources.slice(index * 10, index * 10 + 10))
      display.provider = provider
      await publish(display)
      await pair(display)
      if (provider <= 1 && index === 0) {
        await owner('/integrations/' + integrations[provider] + '/write-policy', write('PUT', { allowDeviceControl: true }))
      }
      displays.push(display)
    }
  }
  const large = await configure('100-widget publication measurement', catalogs[0])
  return { owner, displays, integrations, large, publish, restoreParameters: [password, integrations[0], catalogs[0][0].id] }
}

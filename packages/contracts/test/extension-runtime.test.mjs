// The extension manifest's runtime block (ADR-041, HAK-204).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runtimeWidening, v1ExtensionManifestSchema, v1ExtensionRuntimeSchema } from '../src/index.ts'

const digest = 'a'.repeat(64)
const base = {
  formatVersion: 1, id: 'example.nas', title: 'NAS', repository: 'example/nas', version: '1.0.0', compatibility: { serverMajor: 1 }, widgets: [],
  connection: { household: true, settings: [{ key: 'address', label: 'Address' }, { key: 'apiKey', label: 'API key', secret: true }] },
}
const manifest = runtime => ({ ...base, runtime: { module: { path: 'runtime/module.js', sha256: digest }, location: { precision: 'coarse', purpose: 'Weather' }, ...runtime } })
const issues = input => {
  const result = v1ExtensionManifestSchema.safeParse(input)
  return result.success ? [] : result.error.issues.map(issue => issue.path.join('/') + ': ' + issue.message)
}

test('a runtime block declares hosts, devices and where each secret may go', () => {
  assert.deepEqual(issues(manifest({
    network: [{ host: 'api.example.com', purpose: 'Weather' }],
    local: [{ setting: 'address', protocols: ['https', 'wss'], purpose: 'Your NAS' }],
    sendTo: { apiKey: ['local:address'] },
  })), [])
  const parsed = v1ExtensionManifestSchema.parse(manifest({}))
  assert.equal(parsed.runtime.refreshSeconds, 30)
  assert.equal(parsed.runtime.storageBytes, 1024 * 1024)
})

test('the runtime block is checked against the connection settings', () => {
  const cases = {
    'runtime/local/0/setting': manifest({ local: [{ setting: 'missing', protocols: ['http'], purpose: 'x' }] }),
    'runtime/local/0/setting ': manifest({ local: [{ setting: 'apiKey', protocols: ['http'], purpose: 'x' }] }),
    'runtime/sendTo/address': manifest({ sendTo: { address: ['api.example.com'] }, network: [{ host: 'api.example.com', purpose: 'x' }] }),
    'runtime/sendTo/apiKey': manifest({ sendTo: { apiKey: ['evil.example.com'] } }),
    'runtime/location': { ...manifest({}), connection: { ...base.connection, household: false } },
    'runtime/location ': { ...manifest({}), runtime: { module: { path: 'runtime/module.js', sha256: digest } } },
    'runtime/local/0/topics': manifest({ local: [{ setting: 'address', protocols: ['mqtt'], purpose: 'x' }] }),
    'runtime/local/0/topics/0': manifest({ local: [{ setting: 'address', protocols: ['mqtt'], topics: ['a/#/b'], purpose: 'x' }] }),
    'runtime/module/path': manifest({ module: { path: 'runtime/module.wasm', sha256: digest } }),
  }
  for (const [path, input] of Object.entries(cases)) {
    const found = issues(input)
    assert.ok(found.some(issue => issue.startsWith(path.trim() + ':')), `${path.trim()} is reported: ${JSON.stringify(found)}`)
  }
})

test('an update asks again only for what it adds (HAK-213)', () => {
  const base = v1ExtensionRuntimeSchema.parse({
    module: { path: 'runtime/module.js', sha256: 'a'.repeat(64) },
    network: [{ host: 'api.example.com', purpose: 'Data' }],
    local: [{ setting: 'address', protocols: ['https'], ports: [443], purpose: 'NAS' }],
    location: { precision: 'coarse', purpose: 'Weather' }, sendTo: { apiKey: ['api.example.com'] },
  })
  const labels = { address: 'NAS address', apiKey: 'API key' }
  assert.deepEqual(runtimeWidening(undefined, base).map(item => item.kind), ['code'], 'a first module asks once for everything')
  assert.deepEqual(runtimeWidening(base, base), [])
  assert.deepEqual(runtimeWidening(base, undefined), [], 'dropping the module narrows')
  const narrower = { ...base, network: [], local: [], location: undefined, sendTo: {}, storageBytes: 0 }
  assert.deepEqual(runtimeWidening(base, narrower), [], 'narrowing applies silently')
  assert.deepEqual(runtimeWidening(base, { ...base, module: { ...base.module, sha256: 'b'.repeat(64) } }), [], 'new code alone asks nothing')
  const wider = {
    ...base, network: [...base.network, { host: 'cdn.example.com', purpose: 'Images' }],
    local: [{ ...base.local[0], protocols: ['https', 'wss'], ports: [443, 8443] }],
    location: { precision: 'precise', purpose: 'Stops' }, sendTo: { apiKey: ['api.example.com', 'local:address'] },
    actions: true, storageBytes: base.storageBytes * 2,
  }
  assert.deepEqual(runtimeWidening(base, wider, labels).map(item => item.text), [
    'Connects to cdn.example.com',
    'Uses wss with your NAS address device',
    'Uses port 8443 on your NAS address device',
    'Uses the household’s exact location',
    'Sends your API key to your NAS address device',
    'Responds when someone uses its widgets’ controls, such as play or a switch',
    'Stores up to 2048 KB',
  ])
})

test('an OAuth sign-in names declared hosts and the client settings, and adding one asks again (HAK-212)', () => {
  const withClient = runtime => ({ ...manifest(runtime), connection: { ...base.connection, settings: [...base.connection.settings,
    { key: 'clientId', label: 'Client ID' }, { key: 'clientSecret', label: 'Client secret', secret: true }] } })
  const oauth = {
    provider: 'Spotify', authorizeUrl: 'https://accounts.spotify.com/authorize', tokenUrl: 'https://accounts.spotify.com/api/token',
    scopes: ['user-read-playback-state'], clientId: 'clientId', clientSecret: 'clientSecret', sendTo: ['api.spotify.com'], purpose: 'What is playing',
  }
  const network = [{ host: 'accounts.spotify.com', purpose: 'Sign-in' }, { host: 'api.spotify.com', purpose: 'Playback' }]
  assert.deepEqual(issues(withClient({ network, oauth })), [])
  assert.deepEqual(issues(withClient({ network: network.slice(1), oauth })), ['runtime/oauth/tokenUrl: Declare accounts.spotify.com in network: Haku calls it for tokens.'])
  assert.deepEqual(issues(withClient({ network, oauth: { ...oauth, clientId: 'apiKey' } })), ["runtime/oauth/clientId: Declare apiKey as a setting that isn't secret."])
  assert.deepEqual(issues(withClient({ network, oauth: { ...oauth, clientSecret: 'clientId' } })), ['runtime/oauth/clientSecret: Declare clientId as a secret setting.'])
  assert.ok(issues(withClient({ network, oauth: { ...oauth, authorizeUrl: 'http://accounts.spotify.com/authorize' } })).length)
  assert.ok(issues(withClient({ network, oauth: { ...oauth, authorizeParams: { state: 'x' } } })).length, 'Haku sets state itself')

  const before = v1ExtensionRuntimeSchema.parse({ module: { path: 'm.js', sha256: digest }, network })
  const after = v1ExtensionRuntimeSchema.parse({ module: { path: 'm.js', sha256: digest }, network, oauth })
  assert.deepEqual(runtimeWidening(before, after), [{ kind: 'signin', text: 'Signs in to your Spotify account (accounts.spotify.com)' }])
  const more = v1ExtensionRuntimeSchema.parse({ module: { path: 'm.js', sha256: digest }, network, oauth: { ...oauth, scopes: [...oauth.scopes, 'user-modify-playback-state'] } })
  assert.deepEqual(runtimeWidening(after, more), [{ kind: 'signin', text: 'Asks Spotify for more access: user-modify-playback-state' }])
  assert.deepEqual(runtimeWidening(more, after), [], 'fewer scopes apply without asking')

  // Device sign-in (HAK-510): a code the Owner enters on the provider's site, from a declared host.
  const device = { ...oauth, flow: 'device', authorizeUrl: undefined, deviceUrl: 'https://accounts.spotify.com/api/device' }
  assert.deepEqual(issues(withClient({ network, oauth: device })), [])
  assert.deepEqual(issues(withClient({ network, oauth: { ...device, deviceUrl: 'https://login.example.com/device' } })),
    ['runtime/oauth/deviceUrl: Declare login.example.com in network: Haku calls it for the sign-in code.'])
  assert.ok(issues(withClient({ network, oauth: { ...device, authorizeUrl: oauth.authorizeUrl } })).length, 'one flow at a time')
  assert.ok(issues(withClient({ network, oauth: { ...oauth, flow: 'device' } })).length, 'the device flow needs deviceUrl')
  // Steps the module writes itself (HAK-703).
  const plex = { provider: 'Plex', flow: 'module', sendTo: ['plex.tv'], purpose: 'Your Plex' }
  const plexHost = [{ host: 'plex.tv', purpose: 'Signs you in to Plex' }]
  assert.deepEqual(issues(withClient({ network: plexHost, oauth: plex })), [])
  for (const extra of [{ tokenUrl: 'https://plex.tv/token' }, { clientId: 'clientId' }, { address: 'url' }, { scopes: ['all'] }]) {
    assert.ok(issues(withClient({ network: plexHost, oauth: { ...plex, ...extra } })).length, `${Object.keys(extra)} is the module's to do`)
  }
  for (const key of ['tokenUrl', 'clientId']) assert.ok(issues(withClient({ network, oauth: { ...device, [key]: undefined } })).length, `the device flow needs ${key}`)
  const onDevice = v1ExtensionRuntimeSchema.parse({ module: { path: 'm.js', sha256: digest }, network, oauth: device })
  assert.deepEqual(runtimeWidening(after, onDevice), [{ kind: 'signin', text: 'Signs in to Spotify at accounts.spotify.com' }])
  // The module gets the token there, so an update that moves to its own steps asks the Owner.
  const inModule = v1ExtensionRuntimeSchema.parse({ module: { path: 'm.js', sha256: digest }, network, oauth: { provider: 'Spotify', flow: 'module', sendTo: device.sendTo, purpose: device.purpose } })
  assert.deepEqual(runtimeWidening(onDevice, inModule).filter(({ kind }) => kind === 'signin'), [{ kind: 'signin', text: 'Signs in to Spotify with steps of its own' }])
})

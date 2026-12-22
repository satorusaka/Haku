// Settings that hold a list of secret addresses, such as private calendar links (HAK-554).
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { connectionSettingValueIssue, parseConnectionSettingValue, readGuideStep, runtimeWidening, shownAddresses, v1ExtensionManifestSchema, v1ExtensionRuntimeSchema } from '@haku/contracts'
import { askAddressCheck } from '@haku/extension-host/check'
import { startRunner } from '@haku/extension-host/host'
import { runtimeDeclarationFromManifest } from '@haku/extension-host/registry'
import { checkSettings } from '@haku/extension-host/settings'
import { mergeGrant } from '../src/v1/modules/extensions/grants.ts'

const calendars = {
  key: 'calendars', label: 'Calendars', type: 'addresses', maxItems: 3, required: true,
  addresses: { item: 'calendar', guides: [
    { title: 'Google', field: 'Secret address', steps: ['Open [Google Calendar settings](https://calendar.google.com/calendar/r/settings)', 'Copy **Secret address in iCal format**'] },
  ] },
}
const manifest = (settings = [calendars], runtime = {}) => ({
  formatVersion: 1, id: 'example.links', title: 'Links', repository: 'example/links', version: '1.0.0', compatibility: { serverMajor: 1 }, widgets: [],
  connection: { settings },
  runtime: { module: { path: 'runtime.js', sha256: 'a'.repeat(64) }, addresses: [{ setting: 'calendars', purpose: 'Reads your calendars' }], ...runtime },
})
const problems = value => (v1ExtensionManifestSchema.safeParse(value).error?.issues ?? []).map(issue => `${issue.path.join('.')}: ${issue.message}`)
const secret = 'https://calendar.example.com/private-abc123/basic.ics'
const declaration = { settings: [calendars] }
const save = (items, stored) => checkSettings(declaration, { calendars: JSON.stringify(items) }, stored)
const stored = items => ({ calendars: JSON.stringify(items) })
const stops = []
after(() => { for (const stop of stops) stop() })

test('a manifest declares a list of addresses, and the runtime that reads them', () => {
  assert.deepEqual(problems(manifest()), [])
  assert.match(problems(manifest(undefined, { addresses: [] })).join(), /Declare calendars in runtime\.addresses/)
  assert.match(problems(manifest([])).join(), /Declare calendars in connection\.settings as an addresses setting/)
  assert.match(problems(manifest([{ ...calendars, addresses: undefined }])).join(), /Say what one address is/)
  assert.match(problems(manifest([{ ...calendars, maxItems: undefined }])).join(), /Say how many items/)
  assert.match(problems(manifest([{ ...calendars, secret: true }])).join(), /Only a text setting can be secret/)
})

test('a guide’s steps have bold words and links to the web', () => {
  assert.deepEqual(readGuideStep('Open [settings](https://example.com/a) and copy **the link**'),
    [{ text: 'Open ' }, { text: 'settings', url: 'https://example.com/a' }, { text: ' and copy ' }, { text: 'the link', bold: true }])
  const guide = step => problems(manifest([{ ...calendars, addresses: { item: 'calendar', guides: [{ title: 'Google', steps: [step] }] } }])).join()
  assert.equal(guide('Copy **the link**'), '')
  assert.match(guide('Open [settings](javascript:alert)'), /A link in a step/)
})

test('a pasted link becomes a stored item with its own id, and a calendar link opens over https', () => {
  const { values, issues } = save([{ label: 'Family', url: ' webcal://calendar.example.com/private-abc123/basic.ics ' }, { url: 'calendar.example.com/work.ics' }])
  assert.deepEqual(issues, [])
  const [family, work] = JSON.parse(values.calendars)
  assert.match(family.id, /^[a-z0-9]{12}$/)
  assert.notEqual(family.id, work.id)
  assert.deepEqual({ ...family, id: '' }, { id: '', label: 'Family', url: secret })
  assert.deepEqual({ ...work, id: '' }, { id: '', label: 'calendar.example.com', url: 'https://calendar.example.com/work.ics' })
})

test('saved links keep their address when renamed or reordered, and can be replaced or removed', () => {
  const before = stored([{ id: 'one', label: 'Family', url: secret }, { id: 'two', label: 'Work', url: 'https://calendar.example.com/work.ics' }])
  const after = JSON.parse(save([{ id: 'two', label: 'Office', host: 'calendar.example.com' }, { id: 'one' }], before).values.calendars)
  assert.deepEqual(after, [{ id: 'two', label: 'Office', url: 'https://calendar.example.com/work.ics' }, { id: 'one', label: 'Family', url: secret }])
  const replaced = JSON.parse(save([{ id: 'one', url: 'https://calendar.example.com/new.ics' }], before).values.calendars)
  assert.deepEqual(replaced, [{ id: 'one', label: 'Family', url: 'https://calendar.example.com/new.ics' }])
  assert.equal(checkSettings(declaration, {}, before).values.calendars, before.calendars)
})

test('a link that can’t be used is refused with a reason that doesn’t repeat it', () => {
  const reason = (items, before) => save(items, before).issues.map(issue => issue.message).join()
  assert.match(reason([{ url: 'ftp://calendar.example.com/private-abc123' }]), /isn’t a web address/)
  assert.match(reason([{ url: 'https://me:private-abc123@calendar.example.com/' }]), /isn’t a web address/)
  assert.match(reason([{ id: 'gone', label: 'Family' }]), /Paste the address/)
  assert.match(reason([{ url: secret }, { url: secret }]), /already/)
  assert.match(reason([1, 2, 3, 4].map(n => ({ url: `${secret}?${n}` }))), /at most 3/)
  assert.match(reason([]), /Enter Calendars/)
  assert.doesNotMatch(reason([{ url: 'ftp://calendar.example.com/private-abc123' }]), /private/)
  assert.equal(connectionSettingValueIssue(calendars, 'not a list'), 'Calendars is a list of addresses.')
})

test('nothing outside the server’s own requests sees a saved address', () => {
  const value = stored([{ id: 'one', label: 'Family', url: secret }]).calendars
  assert.deepEqual(parseConnectionSettingValue(calendars, value), [{ id: 'one', label: 'Family', host: 'calendar.example.com' }])
  assert.deepEqual(shownAddresses(value), [{ id: 'one', label: 'Family', host: 'calendar.example.com' }])
})

test('the Owner approves reading the addresses they enter', () => {
  const runtime = v1ExtensionRuntimeSchema.parse(manifest().runtime)
  const without = { ...runtime, addresses: [] }
  assert.deepEqual(runtimeWidening(without, runtime, { calendars: 'Calendars' }), [{ kind: 'host', text: 'Connects to the addresses you enter in Calendars' }])
  assert.deepEqual(runtimeWidening(runtime, runtime), [])
  assert.deepEqual(mergeGrant(runtime, without).addresses, runtime.addresses)
  assert.deepEqual(mergeGrant(without, runtime).addresses, runtime.addresses)
})

const code = `globalThis.__module = {
  catalog: async (ctx, id = 'one', init = {}) => { const r = await ctx.fetch(ctx.address('calendars', id), init); return { status: r.status, body: await r.text(), settings: ctx.settings } },
  refresh: async ctx => ctx.address('calendars', 'one'),
  invoke: async (ctx, url) => (await ctx.fetch(url.replace('KEY', ctx.address('calendars', 'one')))).status,
  history: async (ctx, message) => { ctx.log('info', message); throw new Error(message) },
  check: async (ctx, { key, id }) => { const file = await ctx.readCalendar(ctx.address(key, id), { start: '2026-12-22', end: '2026-12-23' }); return { label: file.name, detail: file.events.length + ' events' } } }`
async function start({ url = secret, resolve = async () => ['8.8.8.8'], respond, ...options } = {}) {
  const requests = [], logs = []
  const runner = await startRunner({
    code, runtime: runtimeDeclarationFromManifest(v1ExtensionManifestSchema.parse(manifest())), values: stored([{ id: 'one', label: 'Family', url }]), household: null,
    resolve, respond: async request => { requests.push(request); return respond?.(request) ?? { status: 200, headers: {}, body: Buffer.from('hello') } },
    onLog: (_level, message) => logs.push(message), ...options,
  })
  stops.push(() => runner.stop())
  return { runner, requests, logs }
}

test('a module asks for a saved address without seeing it', async () => {
  const { runner, requests } = await start({ url: `${secret}?key=a%2Fb` })
  const { value, error } = await runner.call('catalog', ['one', { headers: { accept: 'text/calendar' } }])
  assert.equal(error, undefined)
  assert.deepEqual(value, { status: 200, body: 'hello', settings: { calendars: [{ id: 'one', label: 'Family', host: 'calendar.example.com' }] } })
  assert.equal(requests[0].url, `${secret}?key=a%2Fb`)
  assert.doesNotMatch((await runner.call('refresh', [])).value, /private/)
})

test('a saved address can’t be sent anywhere else, or guessed at', async () => {
  const { runner, requests } = await start()
  assert.match((await runner.call('invoke', ['https://calendar.example.com/?u=KEY'])).error, /not one of the extension's declared hosts/)
  assert.match((await runner.call('invoke', ['KEY/more'])).error, /whole address/)
  assert.match((await runner.call('catalog', ['two'])).error, /no address "two" in calendars/)
  assert.equal(requests.length, 0)
  assert.equal(runner.broker.stats.refused, 3)
})

test('a private address works like a device on the network, and Haku’s own stay out of reach', async () => {
  const at = async (url, address, options = {}) => {
    const { runner, requests } = await start({ url, resolve: async () => [address], ...options })
    return { error: (await runner.call('catalog', [])).error, sent: requests.length }
  }
  assert.deepEqual(await at('http://nas.example.com:5000/me.ics', '192.168.1.20'), { error: undefined, sent: 1 })
  assert.deepEqual(await at('https://calendar.example.com:8443/me.ics', '8.8.8.8'), { error: undefined, sent: 1 })
  assert.match((await at('http://calendar.example.com/me.ics', '8.8.8.8')).error, /needs https/)
  assert.match((await at('https://calendar.example.com/me.ics', '127.0.0.1')).error, /reserved for Haku/)
  assert.match((await at('https://calendar.example.com/me.ics', '169.254.169.254')).error, /reserved for Haku/)
  assert.match((await at('http://db.example.com/me.ics', '192.168.1.9', { reservedHosts: new Set(['db.example.com']) })).error, /reserved for Haku/)
})

test('what a module says and logs never repeats a saved address', async () => {
  const { runner, logs } = await start()
  const { error } = await runner.call('history', [`failed ${secret} and /private-abc123/basic.ics`])
  assert.doesNotMatch(error, /private/)
  assert.equal(logs.length, 1)
  assert.doesNotMatch(logs[0], /private/)
})

test('a module names a pasted link before it is saved', async () => {
  const body = Buffer.from(['BEGIN:VCALENDAR', 'X-WR-CALNAME:Family', 'BEGIN:VEVENT', 'UID:a', 'SUMMARY:Dinner', 'DTSTART:20261222T110000Z', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n'))
  const { runner } = await start({ respond: () => ({ status: 200, headers: {}, body }) })
  assert.deepEqual(await askAddressCheck(runner, { key: 'calendars', id: 'one' }), { label: 'Family', detail: '1 events' })
  const { runner: page } = await start()
  assert.deepEqual(await askAddressCheck(page, { key: 'calendars', id: 'one' }), { problem: 'The address didn\'t answer with a calendar.' })
})

// The testing kit runs modules under the rules Haku applies, so what passes here passes there.
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { WebSocketServer } from 'ws'
import { ModuleError, startModule } from '../src/testing.ts'

/** Starts a module from its code. `about` is the rest of its haku.config.ts, `options` the rest of `startModule`. */
async function start(t, code, { settings, runtime = {}, icons } = {}, options = {}) {
  const root = await mkdtemp(join(tmpdir(), 'haku-kit-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  await writeFile(join(root, 'module.js'), code)
  if (icons) {
    await mkdir(join(root, 'icons'))
    for (const name of icons) await writeFile(join(root, 'icons', name + '.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M4 4h16v16H4z"/></svg>')
  }
  const module = await startModule({
    ...options, root,
    extension: { id: 'demo.kit', title: 'Kit', repository: 'demo/kit', version: '1.0.0', haku: '0.4.0', settings, ...(icons ? { icons: 'icons' } : {}), runtime: { module: 'module.js', ...runtime } },
  })
  t.after(() => module.stop())
  return module
}
const catalog = `export const catalog = () => [{ key: 'a', label: 'A', capabilities: ['sensor.number.v1'] }]\n`
const report = value => `[{ key: 'a', capability: 'sensor.number.v1', value: ${value} }]`
const network = [{ host: 'api.example.com', purpose: 'Readings' }]

test('takes settings and a form in the shape the module gets them', async t => {
  const fields = [{ key: 'number', label: 'Flight number' }, { key: 'date', label: 'Leaves on', type: 'date', min: 'today' }]
  const module = await start(t, `${catalog}export const refresh = () => []
  export const options = (ctx, key, { query, fields }) => {
    if (fields.number === 'XX1') throw ctx.fieldError('number', 'No such flight.')
    return [query, fields, ctx.settings.quiet, ctx.settings.trips].map((given, index) => ({ value: String(index), label: JSON.stringify(given) }))
  }`, { settings: [
    { key: 'flights', label: 'Flights', type: 'choices', maxItems: 3, required: false, item: 'flight', fields },
    { key: 'quiet', label: 'Quiet', type: 'timeRange' }, { key: 'trips', label: 'Trips', type: 'list', maxItems: 3, required: false, item: 'trip', fields },
  ] }, { now: '2027-01-01T02:00:00Z', settings: { quiet: { start: '22:00', end: '07:00' }, trips: [{ number: 'SQ1', date: '2027-01-02' }] } })
  const { options: found } = await module.find('flights', { number: 'TR805', date: '2027-02-12' })
  assert.deepEqual(found.map(({ label }) => JSON.parse(label)), ['', { number: 'TR805', date: '2027-02-12' }, { start: '22:00', end: '07:00' }, [{ id: 'item1', number: 'SQ1', date: '2027-01-02' }]])
  await assert.rejects(module.find('flights', { number: 'TR805', date: '2026-12-31' }), error => error.field === 'date')
  await assert.rejects(module.find('flights', { number: 'XX1', date: '2027-02-12' }), error => error instanceof ModuleError && error.field === 'number')
})

test('finds by one of several forms, searches inside one, and refuses what Studio couldn’t show', async t => {
  const airport = (key, label) => ({ key, label, type: 'choice', search: true })
  const module = await start(t, `${catalog}export const refresh = () => []
  export const options = (ctx, key, { query, form, field, fields }) => {
    if (field) return [{ value: 'KIX', label: [form, field, query].join(' ') }]
    if (form === 'number') return { options: [], message: 'Not that day.', try: [{ date: '2027-02-12' }] }
    return [{ value: 'a', label: fields.from.value + ' to ' + fields.to.value, start: { text: '03:05' }, ...fields.from.value === 'SIN' ? { end: { text: '10:15' } } : {} }]
  }`, { settings: [{ key: 'flights', label: 'Flights', type: 'choices', maxItems: 3, required: false, item: 'flight', find: 'auto', forms: [
    { key: 'number', label: 'Number', fields: [{ key: 'number', label: 'Number' }, { key: 'date', label: 'Leaves on', type: 'date' }] },
    { key: 'route', label: 'Route', fields: [airport('from', 'From'), airport('to', 'To')], swap: ['from', 'to'] },
  ] }] }, {})
  const sin = { value: 'SIN', label: 'Singapore' }, kix = { value: 'KIX', label: 'Osaka' }
  assert.deepEqual(await module.search('flights', 'osa', { form: 'route', field: 'to' }), [{ value: 'KIX', label: 'route to osa' }])
  assert.deepEqual(await module.find('flights', { number: 'TR805', date: '2027-02-11' }, 'number'), { options: [], message: 'Not that day.', try: [{ date: '2027-02-12' }] })
  assert.equal((await module.find('flights', { from: sin, to: kix }, 'route')).options[0].label, 'SIN to KIX')
  await assert.rejects(module.find('flights', { from: kix, to: sin }, 'route'), /a start and an end, or neither/)
  await assert.rejects(module.find('flights', { number: 'TR805' }), /no form/)
  await assert.rejects(module.search('flights', 'x', { form: 'number', field: 'number' }), /no search/)
})

test('fills in secrets where they may go, and refuses hosts the extension doesn’t declare', async t => {
  const module = await start(t, `${catalog}export async function refresh(ctx) {
    await ctx.fetch('https://elsewhere.example/').catch(error => ctx.log('warn', error.message))
    const answer = await ctx.fetch('https://api.example.com/now', { headers: { 'x-key': ctx.secret('apiKey') } })
    return ${report('await answer.json()')}
  }`, {
    settings: [{ key: 'apiKey', label: 'API key', secret: true }], runtime: { network, sendTo: { apiKey: ['api.example.com'] } },
  }, { settings: { apiKey: 'made-up-key' }, respond: () => Response.json({ value: 7 }) })
  await module.catalog()
  assert.deepEqual((await module.refresh())[0].value, { value: 7 })
  assert.deepEqual(module.requests.map(({ url, headers }) => [url.href, headers['x-key']]), [['https://api.example.com/now', 'made-up-key']])
  assert.equal(module.refused['elsewhere.example'], 1)
  assert.equal(module.logs[0].level, 'warn')
})

test('sends more requests than Haku runs at once in turn', async t => {
  let running = 0, most = 0
  const module = await start(t, `${catalog}export async function refresh(ctx) {
    const answers = await Promise.all(Array.from({ length: 10 }, (_, index) => ctx.fetch('https://api.example.com/' + index).then(answer => answer.json())))
    return ${report('{ value: answers.reduce((sum, value) => sum + value) }')}
  }`, { runtime: { network } }, { respond: async ({ url }) => {
    most = Math.max(most, ++running)
    await new Promise(resolve => setTimeout(resolve, 10))
    running--
    return Response.json(Number(url.pathname.slice(1)))
  } })
  await module.catalog()
  assert.deepEqual([(await module.refresh())[0].value, most], [{ value: 45 }, 4])
})

test('has the globals its types promise, and writes console to the log', async t => {
  const types = await readFile(new URL('../src/sandbox.d.ts', import.meta.url), 'utf8')
  const names = [...types.matchAll(/^declare (?:var|function) (\w+)/gm)].map(([, name]) => name)
  assert.ok(names.length > 15)
  const module = await start(t, `${catalog}export const refresh = () => {
    const missing = ${JSON.stringify(names)}.filter(name => globalThis[name] === undefined)
    const loop = { name: 'loop' }; loop.self = loop
    console.log('missing', missing, { a: 1 }, new Map([['b', 2n]]), undefined)
    console.error(new TypeError('No'), loop)
    return []
  }`)
  await module.refresh(['a'])
  assert.deepEqual(module.logs, [{ level: 'info', message: 'missing [] {"a":1} [["b","2n"]] undefined' }, { level: 'error', message: 'TypeError: No {"name":"loop","self":"[circular]"}' }])
})

test('formats and sorts by locale as a browser does, in the household’s time zone', async t => {
  const module = await start(t, `${catalog}const at = new Date('2026-12-23T17:00:00Z')
  const top = new Intl.DateTimeFormat('en-GB', { timeStyle: 'short' })
  const tries = {
    day: () => at.toLocaleDateString('en-SG', { weekday: 'long', day: 'numeric', month: 'long' }), plain: () => at.toLocaleDateString(),
    elsewhere: () => at.toLocaleString('en-GB', { timeZone: 'Europe/London', timeStyle: 'short' }), top: () => top.format(at), zone: () => top.resolvedOptions().timeZone,
    number: () => (1234.5).toLocaleString(), money: () => (1234.5).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' }), large: () => 12345678901234567890n.toLocaleString('en'),
    numeric: () => ['10', '9'].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).join(' '), names: () => ['b', 'é', 'A', 'f', 'B', 'a', 'a b', 'a-b'].sort((a, b) => a.localeCompare(b)).join(' '),
    collator: () => ['x 10', 'x 9'].sort(new Intl.Collator('en', { numeric: true }).compare).join(' '), base: () => 'a'.localeCompare('A', 'en', { sensitivity: 'base' }), again: () => 'a'.localeCompare('A', 'en'),
    plural: () => new Intl.PluralRules('en', { type: 'ordinal' }).select(2), ago: () => new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(-1, 'day'), list: () => new Intl.ListFormat('en').format(['a', 'b', 'c']),
    region: () => new Intl.DisplayNames('en', { type: 'region' }).of(new Intl.Locale('en-SG').region), words: () => [...new Intl.Segmenter('en', { granularity: 'word' }).segment('hi you')].length,
    parts: () => new Intl.NumberFormat('en', { style: 'unit', unit: 'percent' }).formatToParts(5).length, upper: () => 'i'.toLocaleUpperCase('tr'), never: () => new Date(NaN).toLocaleDateString(),
    wrongZone: () => at.toLocaleDateString('en', { timeZone: 'Mars/Base' }), wrongLocale: () => 'a'.localeCompare('B', 'not a tag'), wrongTime: () => top.format(NaN),
  }
  export const refresh = ctx => { for (const [name, run] of Object.entries(tries)) { let answer; try { answer = run() } catch (error) { answer = error.name } ctx.log('info', name + ': ' + answer) } return [] }`, {}, { timeZone: 'Asia/Singapore' })
  await module.refresh(['a'])
  assert.deepEqual(module.logs.map(({ message }) => message), [
    'day: Thursday, 24 December', 'plain: 12/24/2026', 'elsewhere: 17:00', 'top: 01:00', 'zone: Asia/Singapore', 'number: 1,234.5', `money: ${(1234.5).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' })}`, 'large: 12,345,678,901,234,567,890',
    'numeric: 9 10', 'names: a A a b a-b b B é f', 'collator: x 9 x 10', 'base: 0', 'again: -1', 'plural: two', 'ago: yesterday', 'list: a, b, and c', 'region: Singapore', 'words: 3', 'parts: 2', 'upper: İ', 'never: Invalid Date',
    'wrongZone: RangeError', 'wrongLocale: RangeError', 'wrongTime: RangeError',
  ])
})

test('takes the standard capabilities for history and calendar dates', async t => {
  const module = await start(t, `export const catalog = () => [
    { key: 'a', label: 'A', capabilities: ['sensor.number.v1', 'history.sample.v1'] }, { key: 'b', label: 'B', capabilities: ['calendar.range.v1'] },
  ]
  export const refresh = () => []`)
  assert.equal((await module.catalog()).length, 2)
})

test('lists resources a module adds in pages, and follows single changes', async t => {
  const module = await start(t, `const resource = (key, label) => ({ key, label: label ?? key, capabilities: ['sensor.number.v1'] })
  export async function catalog(ctx) { await ctx.resources.upsert([resource('a'), resource('b')]); return [resource('c')] }
  export async function refresh(ctx, keys) {
    if (keys.includes('a')) { await ctx.resources.upsert(resource('b', 'Renamed')); await ctx.resources.retire('a') }
    if (keys.includes('b')) await ctx.resources.upsert({ key: 'd', label: 'D', capabilities: ['demo.unknown.v1'] }).catch(error => ctx.log('warn', error.message))
    return keys.map(key => ({ key, capability: 'sensor.number.v1', value: { value: 1 } }))
  }`)
  assert.deepEqual((await module.catalog()).map(({ key }) => key), ['a', 'b', 'c'])
  assert.equal((await module.refresh()).length, 3)
  assert.deepEqual(module.resources.map(({ key, label }) => [key, label]), [['b', 'Renamed'], ['c', 'c']])
  assert.match(module.logs[0].message, /no capability demo\.unknown\.v1/)
  assert.equal((await module.refresh()).length, 2, 'refresh reads what is listed now')
})

test('hands over what arrived in calls as large as Haku’s, and no larger', async t => {
  const server = new WebSocketServer({ host: '127.0.0.1', port: 0 })
  t.after(() => server.close())
  server.on('connection', socket => { for (let count = 0; count < 5; count++) socket.send('x'.repeat(60 * 1024)) })
  const module = await start(t, `export const catalog = async ctx => { await ctx.connections.open('home', ctx.settings.url); return [] }
  export const refresh = () => []
  export const message = (ctx, events) => { ctx.log('info', String(events.filter(({ type }) => type === 'message').length)) }`, {
    settings: [{ key: 'url', label: 'Address' }], runtime: { local: [{ setting: 'url', protocols: ['ws'], purpose: 'Readings' }], live: true },
  }, { settings: { url: 'ws://home.lan/' }, route: () => ({ address: '127.0.0.1', port: server.address().port }) })
  await module.catalog()
  await new Promise(resolve => setTimeout(resolve, 300))
  await module.deliver()
  assert.deepEqual(module.logs.map(({ message }) => message), ['2', '2', '1'])
})

test('says what is in use to a module that follows only that', async t => {
  const code = `${catalog}let used = []
  export const follow = (ctx, keys) => { used = keys }
  export const refresh = (ctx, keys) => used.filter(key => keys.includes(key)).map(key => ({ key, capability: 'sensor.number.v1', value: { value: 1 } }))`
  const module = await start(t, code, { runtime: { live: 'used' } })
  await module.catalog()
  assert.deepEqual(await module.refresh(), [])
  assert.deepEqual((await module.follow(['a'])).map(({ key }) => key), ['a'])
  const other = await start(t, code)
  await assert.rejects(other.follow(['a']), /declare runtime\.live 'used'/)
})

test('reads a calendar file as Haku does', async t => {
  const module = await start(t, `${catalog}export async function refresh(ctx) {
    const { events } = await ctx.readCalendar('https://api.example.com/' + ctx.secret('address'), { start: '2026-12-22', end: '2026-12-29' })
    return ${report('{ value: events.length }')}
  }`, {
    settings: [{ key: 'address', label: 'Address', secret: true }], runtime: { network, sendTo: { address: ['api.example.com'] } },
  }, { settings: { address: 'private.ics' }, household: { latitude: 1, longitude: 2, timeZone: 'Asia/Singapore' },
    respond: ({ url }) => new Response(url.pathname === '/private.ics'
      ? 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:a\r\nDTSTART:20261201T010000Z\r\nRRULE:FREQ=DAILY\r\nEND:VEVENT\r\nEND:VCALENDAR' : 'no') })
  await module.catalog()
  assert.deepEqual((await module.refresh())[0].value, { value: 7 })
})

test('asks for a calendar’s events on any dates, and throws for an answer Haku would refuse', async t => {
  const code = `${catalog}export const refresh = () => []
  export const calendar = (ctx, { key, start }) => ({ events: [{ title: key, start: key === 'bad' ? 'soon' : start + 'T01:00:00Z', end: start + 'T02:00:00Z', allDay: false }] })`
  const module = await start(t, code, { runtime: { calendar: true } })
  const report = await module.calendar('family', '2027-03-01', '2027-04-01')
  assert.deepEqual([report.events[0].title, report.events[0].start], ['family', '2027-03-01T01:00:00.000Z'])
  await assert.rejects(module.calendar('bad', '2027-03-01', '2027-04-01'), /CALENDAR_INVALID at \/events\/0/)
  await assert.rejects((await start(t, code)).calendar('family', '2027-03-01', '2027-04-01'), /declare runtime.calendar/)
})

test('fills in a saved address, and names one the Owner pasted', async t => {
  const settings = [{ key: 'pages', label: 'Pages', type: 'addresses', maxItems: 5, addresses: { item: 'page', guides: [{ title: 'Any', steps: ['Copy the link'] }] } }]
  const runtime = { addresses: [{ setting: 'pages', purpose: 'Reads your pages' }] }
  const module = await start(t, `${catalog}export const refresh = async ctx => { await ctx.fetch(ctx.address('pages', 'home')); return [] }
  export const check = async (ctx, { key, id }) => {
    const answer = await ctx.fetch(ctx.address(key, id))
    if (!answer.ok) throw new Error('Gone')
    return { label: await answer.text(), detail: '1 page' }
  }`, { settings, runtime }, {
    settings: { pages: [{ id: 'home', label: 'Home', url: 'https://pages.example.com/secret' }, { id: 'nas', url: 'http://nas.local/gone' }] },
    respond: ({ url }) => url.pathname === '/secret' ? new Response('Our page') : new Response('', { status: 404 }),
  })
  await module.refresh(['a'])
  assert.equal(module.requests[0].url.href, 'https://pages.example.com/secret')
  assert.deepEqual(await module.check('pages', 'home'), { label: 'Our page', detail: '1 page' })
  await assert.rejects(module.check('pages', 'nas'), /check: Gone/)
})

test('refuses settings an Owner couldn’t save', async t => {
  await assert.rejects(start(t, `${catalog}export const refresh = () => []`, { settings: [{ key: 'apiKey', label: 'API key', secret: true }] }), /apiKey: /)
})

test('throws on a report Haku would refuse, and on a handler that runs too long', async t => {
  const wrong = await start(t, `${catalog}export const refresh = () => ${report("{ value: 'seven' }")}`)
  await wrong.catalog()
  await assert.rejects(wrong.refresh(), error => error instanceof ModuleError && /Haku would refuse a/.test(error.message))
  const endless = await start(t, `${catalog}export const refresh = () => { for (;;); }`)
  await endless.catalog()
  await assert.rejects(endless.refresh(), ModuleError)
})

test('keeps the test’s time, and a store that survives a restart', async t => {
  const code = `${catalog}export async function refresh(ctx) {
    const first = await ctx.store.get('first') ?? ctx.now()
    await ctx.store.set('first', first)
    return ${report('{ value: (ctx.now() - first) / 1000 }')}
  }`
  const now = '2026-12-12T02:00:00Z'
  const module = await start(t, code, {}, { now })
  await module.catalog()
  assert.equal((await module.refresh())[0].value.value, 0)
  module.advance(90_000)
  assert.equal((await module.refresh())[0].value.value, 90)
  const restarted = await start(t, code, {}, { now: module.now + 10_000, store: module.store })
  assert.equal((await restarted.refresh(['a']))[0].value.value, 100)
})

test('the request budget runs out as it does in Haku, and refills with time', async t => {
  const module = await start(t, `${catalog}export async function refresh(ctx) {
    let sent = 0
    for (; sent < 5; sent++) try { await ctx.fetch('https://api.example.com/') } catch { break }
    return ${report('{ value: sent }')}
  }`, { runtime: { network } }, { now: '2026-12-12T02:00:00Z', limits: { burst: 3, perMinute: 60 }, respond: () => new Response('') })
  await module.catalog()
  assert.equal((await module.refresh())[0].value.value, 3)
  module.advance(2000)
  assert.equal((await module.refresh())[0].value.value, 2)
})

test('sends actions, and searches a choices setting', async t => {
  const module = await start(t, `${catalog}export const refresh = () => []
  export const invoke = (ctx, { action }) => action === 'press' ? 'accepted' : 'declined'
  export const options = (ctx, key, { query }) => [{ value: query, label: key }]`, {
    settings: [{ key: 'stops', label: 'Stops', type: 'choices', maxItems: 3, required: false }], runtime: { actions: true },
  })
  assert.equal(await module.invoke({ key: 'a', capability: 'control.press.v1', action: 'press' }), 'accepted')
  assert.deepEqual(await module.search('stops', 'orchard'), [{ value: 'orchard', label: 'stops' }])
})

test('delivers what arrives on a connection', async t => {
  const server = new WebSocketServer({ host: '127.0.0.1', port: 0 })
  t.after(() => server.close())
  await new Promise(resolve => server.once('listening', resolve))
  const sent = new Promise(resolve => server.on('connection', socket => { socket.send('21', resolve) }))
  const module = await start(t, `${catalog}export async function refresh(ctx) {
    await ctx.connections.open('live', ctx.settings.address)
    return []
  }
  export const message = (ctx, events) => events.filter(({ type }) => type === 'message').map(({ data }) => (${report('{ value: Number(data) }')})[0])`, {
    settings: [{ key: 'address', label: 'Address', type: 'address' }],
    runtime: { local: [{ setting: 'address', protocols: ['ws'], purpose: 'The device' }] },
  }, { settings: { address: 'ws://device.local:80' }, route: () => ({ address: '127.0.0.1', port: server.address().port }) })
  await module.catalog()
  await module.refresh()
  await sent
  let reports = []
  for (let tries = 0; tries < 100 && !reports.length; tries++) {
    reports = await module.deliver()
    if (!reports.length) await new Promise(resolve => setTimeout(resolve, 10))
  }
  assert.deepEqual(reports.map(({ value }) => value), [{ value: 21 }])
})

test('checks a photo source as Haku does, and fetches a photo with its key', async t => {
  const module = await start(t, `${catalog}export const refresh = () => []
    const photo = (ctx, id) => ({ id, width: 40, height: 30, image: { url: 'https://api.example.com/' + id, headers: { 'x-key': ctx.secret('apiKey') } } })
    export const browse = (ctx, { path }) => path === 'wrong' ? { collections: [{ kind: 'person', id: 'p', label: 'Ann' }] }
      : { collections: [{ kind: 'album', id: 'a', label: 'Holidays' }], photos: [photo(ctx, 'one')] }
    export const search = (ctx, { query }) => ({ photos: [{ ...photo(ctx, 'two'), label: query }] })
    export const resolve = (ctx, { picks, cursor }) => picks[0].id === 'bad' ? { photos: [{ id: 'x' }] }
      : cursor ? { photos: [photo(ctx, 'two')] } : { photos: [photo(ctx, 'one')], next: '2' }`, {
    settings: [{ key: 'apiKey', label: 'API key', secret: true }],
    runtime: { network, sendTo: { apiKey: ['api.example.com'] }, photos: { picks: ['album'], search: true } },
  }, { settings: { apiKey: 'made-up-key' }, respond: () => new Response('jpeg', { headers: { 'content-type': 'image/jpeg' } }) })
  const { photos } = module
  assert.equal((await photos.browse()).collections[0].label, 'Holidays')
  assert.equal((await photos.search('beach')).photos[0].label, 'beach')
  const album = await photos.resolve([{ kind: 'album', id: 'a' }])
  assert.deepEqual(album.photos.map(({ id }) => id), ['one', 'two'])
  assert.equal(String(await photos.fetch(album.photos[0].image)), 'jpeg')
  assert.equal(module.requests[0].headers['x-key'], 'made-up-key')
  await assert.rejects(photos.browse('wrong'), error => error instanceof ModuleError && /declare person/.test(error.message))
  await assert.rejects(photos.resolve([{ kind: 'album', id: 'bad' }]), error => error instanceof ModuleError && /photos\/0: width/.test(error.message))
})

test('tells a photo source the household’s date', async t => {
  const { photos } = await start(t, `${catalog}export const refresh = () => []
    export const browse = (ctx, { today }) => ({ collections: [{ kind: 'day', label: today }] })
    export const resolve = (ctx, { today }) => ({ photos: [{ id: today, width: 4, height: 3, image: 'https://api.example.com/one' }] })`, {
    runtime: { network, photos: { picks: ['day'] } },
  }, { now: '2026-12-21T17:00:00Z', household: { latitude: 1.29, longitude: 103.85, timeZone: 'Asia/Singapore' } })
  assert.equal((await photos.browse()).collections[0].label, '2026-12-22')
  assert.equal((await photos.resolve([{ kind: 'day' }])).photos[0].id, '2026-12-22')
})

test('takes a sign-in the module writes through its steps, and ends one the service refuses', async t => {
  const code = `${catalog}export const signIn = {
    async start(ctx) {
      await ctx.store.set('app', 'kit')
      const { code, id } = await (await ctx.fetch('https://api.example.com/codes', { method: 'POST' })).json()
      return { code, url: 'https://example.com/link', pollSeconds: 0.1, state: id }
    },
    async poll(ctx, id) {
      const { token, status } = await (await ctx.fetch('https://api.example.com/codes/' + id + '?app=' + await ctx.store.get('app'))).json()
      return token ? { token } : status
    },
    async end(ctx) { await ctx.fetch('https://api.example.com/out', { headers: { authorization: ctx.secret('oauth') } }) },
  }
  export async function refresh(ctx) {
    ctx.log('info', String(ctx.oauth.signedIn))
    await ctx.oauth.renew()
  }`
  const about = { runtime: { network, oauth: { provider: 'Example', flow: 'module', sendTo: ['api.example.com'], purpose: 'Readings' } } }
  const answers = [{ code: 'ABCD', id: 7 }, { status: 'waiting' }, { token: 'made-up-token' }, { status: 'soon' }, { code: 'two\nlines' }]
  const module = await start(t, code, about, { respond: () => Response.json(answers.shift()) })
  const started = await module.signIn.start()
  assert.deepEqual(started, { code: 'ABCD', url: 'https://example.com/link', completeUrl: null, expiresSeconds: 600, pollSeconds: 1, state: 7 })
  assert.equal(await module.signIn.poll(started.state), 'waiting')
  assert.deepEqual(await module.signIn.poll(started.state), { token: 'made-up-token' })
  assert.equal(module.requests.at(-1).url.href, 'https://api.example.com/codes/7?app=kit')
  await assert.rejects(module.signIn.poll(7), /signIn\.poll must return/)
  await assert.rejects(module.signIn.start(), /return a code/)

  const signedIn = await start(t, code, about, { signedIn: 'made-up-token', respond: () => new Response() })
  await signedIn.signIn.end()
  assert.equal(signedIn.requests[0].headers.authorization, 'made-up-token')
  await assert.rejects(signedIn.refresh(['a']), /Example ended the sign-in/)
  assert.deepEqual(signedIn.logs.map(({ message }) => message), ['true'])

  const standard = await start(t, code, { runtime: { network } })
  await assert.rejects(standard.signIn.start(), /declare oauth\.flow 'module'/)
})

test('asks for one widget’s report, and refuses what Haku would (HAK-723)', async t => {
  const module = await start(t, `${catalog}export const refresh = () => ${report('{ value: 1 }')}
  export const report = (ctx, { settings }) => settings.most === undefined ? null : { value: settings.most }`)
  await module.catalog()
  assert.deepEqual(await module.report('a', 'sensor.number.v1', { most: 5 }), { value: 5 })
  assert.equal(await module.report('a', 'sensor.number.v1'), null)
  await assert.rejects(module.report('a', 'sensor.number.v1', { most: 'five' }), /Haku would refuse a: value/)
})

test('a resource may suggest one of the extension\'s own icons, but only one it has (HAK-338)', async t => {
  const suggesting = icon => `export const catalog = () => [{ key: 'a', label: 'A', icon: '${icon}', capabilities: ['sensor.number.v1'] }]\n`
  const own = await start(t, suggesting('demo.kit:bus_stop'), { icons: ['bus_stop'] })
  assert.equal((await own.catalog())[0].icon, 'demo.kit:bus_stop')
  const missing = await start(t, suggesting('demo.kit:tram'), { icons: ['bus_stop'] })
  await assert.rejects(missing.catalog(), error => error instanceof ModuleError && /demo\.kit:tram, which the extension's icons don't have/.test(error.message))
})

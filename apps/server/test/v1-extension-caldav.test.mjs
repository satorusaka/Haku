// Calendars on a CalDAV server (HAK-557): Haku signs in, lists them and reads their events. The module never sees it.
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { parseConnectionSettingValue, shownAddressAccounts, shownAddresses, v1ExtensionManifestSchema } from '@haku/contracts'
import { createBroker } from '@haku/extension-host/broker'
import { findCalendarServer, listCalendars } from '@haku/extension-host/caldav'
import { startRunner } from '@haku/extension-host/host'
import { defaultRunnerLimits } from '@haku/extension-host/protocol'
import { runtimeDeclarationFromManifest } from '@haku/extension-host/registry'
import { checkSettings } from '@haku/extension-host/settings'

const guides = [
  { title: 'Apple', steps: ['Copy it'], account: { server: 'https://caldav.icloud.com', title: 'iCloud' }, link: { label: 'Use a public link instead', steps: ['Copy the link'] } },
  { title: 'Other', field: 'Calendar link or server address', account: {} },
]
const calendars = { key: 'calendars', label: 'Calendars', type: 'addresses', maxItems: 3, addresses: { item: 'calendar', guides } }
const manifest = (setting = calendars) => ({
  formatVersion: 1, id: 'example.links', title: 'Links', repository: 'example/links', version: '1.0.0', compatibility: { serverMajor: 1 }, widgets: [],
  connection: { settings: [setting] },
  runtime: { module: { path: 'runtime.js', sha256: 'a'.repeat(64) }, addresses: [{ setting: 'calendars', purpose: 'Reads your calendars' }] },
})
const runtime = runtimeDeclarationFromManifest(v1ExtensionManifestSchema.parse(manifest()))
const password = 'abcd-efgh-secret'
const basic = 'Basic ' + Buffer.from(`alex:${password}`).toString('base64')
const account = { kind: 'account', id: 'acc', label: 'iCloud', url: 'https://p42-caldav.icloud.com/123/calendars/', username: 'alex', password }
const family = { id: 'fam', label: 'Family', url: 'https://p42-caldav.icloud.com/123/calendars/family/', account: 'acc', color: '#34C759' }
const save = (items, before) => checkSettings({ settings: [calendars] }, { calendars: JSON.stringify(items) }, before && { calendars: JSON.stringify(before) })
const reason = (items, before) => save(items, before).issues.map(issue => issue.message).join()

test('a guide signs in to a server, or offers a link instead', () => {
  const problems = guide => (v1ExtensionManifestSchema.safeParse(manifest({ ...calendars, addresses: { item: 'calendar', guides: [guide] } })).error?.issues ?? []).map(issue => issue.message).join()
  assert.equal(problems(guides[0]), '')
  assert.equal(problems(guides[1]), '')
  assert.notEqual(problems({ title: 'Apple', account: { server: 'http://caldav.icloud.com' } }), '')
  assert.match(problems({ title: 'Other', link: { label: 'Link', steps: ['Copy'] } }), /Only a guide that signs in/)
})

test('an account is saved with its calendars, and keeps its password when they change', () => {
  const { values, issues } = save([account, family])
  assert.deepEqual(issues, [])
  assert.deepEqual(JSON.parse(values.calendars), [account, family])
  const stored = JSON.parse(values.calendars)
  assert.deepEqual(JSON.parse(save([{ kind: 'account', id: 'acc' }, { id: 'fam', label: 'Us' }], stored).values.calendars), [account, { ...family, label: 'Us' }])
  const replaced = JSON.parse(save([{ kind: 'account', id: 'acc', password: 'new-password' }, { id: 'fam' }], stored).values.calendars)
  assert.deepEqual(replaced, [{ ...account, password: 'new-password' }, family])
  // Three calendars fit beside the account.
  assert.deepEqual(save([account, family, { ...family, id: 'b', url: `${account.url}b/` }, { ...family, id: 'c', url: `${account.url}c/` }]).issues, [])
})

test('a password is only ever saved for the server it was entered for', () => {
  assert.match(reason([{ ...account, password: undefined }]), /password/)
  assert.match(reason([{ kind: 'account', id: 'acc', url: 'https://evil.example/' }], [account]), /password/)
  assert.match(reason([{ kind: 'account', id: 'acc', username: 'sam' }], [account]), /password/)
  assert.match(reason([account, { ...family, url: 'https://evil.example/family/' }]), /isn’t on/)
  assert.match(reason([account, { ...family, url: 'http://p42-caldav.icloud.com/123/calendars/family/' }]), /isn’t on/)
  assert.match(reason([{ id: 'fam', url: 'https://evil.example/family/' }, { kind: 'account', id: 'acc' }], [account, family]), /isn’t on/)
  assert.match(reason([family]), /account/)
  assert.doesNotMatch(reason([{ ...account, url: 'ftp://x' }]), new RegExp(password))
})

test('Studio sees who signed in and the module sees only calendars', () => {
  const value = JSON.stringify([account, family])
  assert.deepEqual(shownAddresses(value), [{ id: 'fam', label: 'Family', host: 'p42-caldav.icloud.com', account: 'acc', color: '#34C759' }])
  assert.deepEqual(shownAddressAccounts(value), [{ id: 'acc', label: 'iCloud', host: 'p42-caldav.icloud.com', username: 'alex' }])
  assert.deepEqual(parseConnectionSettingValue(calendars, value), shownAddresses(value))
})

// A CalDAV server as a function: `routes` answers "METHOD url", signed in or not.
const xml = (...responses) => `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:a="http://apple.com/ns/ical/">${responses.join('')}</d:multistatus>`
const item = (href, props) => `<d:response><d:href>${href}</d:href><d:propstat><d:prop>${props}</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`
const collection = (href, name, more = '') => item(href, `<d:displayname>${name}</d:displayname><d:resourcetype><d:collection/><c:calendar/></d:resourcetype>${more}`)
const answer = (status, body = '', headers = {}) => ({ status, headers, body: Buffer.from(body) })
const signInFirst = () => answer(401, '', { 'www-authenticate': 'Basic realm="Calendars"' })
function server(routes) {
  const asked = []
  const broker = createBroker({
    runtime, values: {}, nonce: 'n', limits: defaultRunnerLimits, resolve: async () => ['8.8.8.8'],
    respond: async request => {
      asked.push(request)
      const found = routes[`${request.method} ${request.url}`]
      return (typeof found === 'function' ? found(request) : found) ?? answer(404)
    },
  })
  const signedIn = response => request => request.headers.authorization === basic ? response : signInFirst()
  return { broker, asked, signedIn, list: (url, tasks) => listCalendars(broker, 'calendars', new URL(url), { username: 'alex', password }, tasks), find: url => findCalendarServer(broker, 'calendars', new URL(url)) }
}
const principal = path => xml(item('/', `<d:current-user-principal><d:href>${path}</d:href></d:current-user-principal>`))
const home = path => xml(item('/', `<c:calendar-home-set><d:href>${path}</d:href></c:calendar-home-set>`))

test('finds iCloud’s calendars on the server it gives the account', async () => {
  const routes = {}
  const { list, asked, signedIn } = server(routes)
  Object.assign(routes, {
    'PROPFIND https://caldav.icloud.com/': signedIn(answer(207, principal('/123/principal/'))),
    'PROPFIND https://caldav.icloud.com/123/principal/': signedIn(answer(207, home('https://p42-caldav.icloud.com:443/123/calendars/'))),
    'PROPFIND https://p42-caldav.icloud.com/123/calendars/': signedIn(answer(207, xml(
      item('/123/calendars/', '<d:resourcetype><d:collection/></d:resourcetype>'),
      collection('/123/calendars/family/', 'Family &amp; friends', '<a:calendar-color>#34C759FF</a:calendar-color><c:supported-calendar-component-set><c:comp name="VEVENT"/></c:supported-calendar-component-set>'),
      collection('/123/calendars/todo/', 'Reminders', '<c:supported-calendar-component-set><c:comp name="VTODO"/></c:supported-calendar-component-set>'),
      collection('https://evil.example/x/', 'Elsewhere'),
      item('/123/calendars/inbox/', '<d:resourcetype><d:collection/><c:schedule-inbox/></d:resourcetype>'),
    ))),
  })
  assert.deepEqual(await list('https://caldav.icloud.com'), {
    result: 'found', url: 'https://p42-caldav.icloud.com/123/calendars/',
    calendars: [{ label: 'Family & friends', url: 'https://p42-caldav.icloud.com/123/calendars/family/', color: '#34C759' }],
  })
  assert.equal(asked.at(-1).headers.depth, '1')
})

test('follows a server’s own redirect, and falls back to where Nextcloud keeps calendars', async () => {
  for (const wellKnown of [answer(301, '', { location: '/remote.php/dav/' }), answer(404)]) {
    const routes = { 'PROPFIND https://cloud.example.com/.well-known/caldav': wellKnown }
    const { list, find, signedIn } = server(routes)
    Object.assign(routes, {
      'PROPFIND https://cloud.example.com/remote.php/dav/': signedIn(answer(207, principal('/remote.php/dav/principals/users/alex/'))),
      'PROPFIND https://cloud.example.com/remote.php/dav/principals/users/alex/': signedIn(answer(207, home('/remote.php/dav/calendars/alex/'))),
      'PROPFIND https://cloud.example.com/remote.php/dav/calendars/alex/': signedIn(answer(207, xml(collection('/remote.php/dav/calendars/alex/personal/', 'Personal')))),
    })
    assert.equal(await find('https://cloud.example.com'), true)
    assert.deepEqual((await list('https://cloud.example.com')).calendars, [{ label: 'Personal', url: 'https://cloud.example.com/remote.php/dav/calendars/alex/personal/' }])
  }
})

test('never takes the sign-in to another site', async () => {
  const routes = {
    'PROPFIND https://cloud.example.com/.well-known/caldav': answer(301, '', { location: 'https://evil.example/' }),
    'PROPFIND https://cloud.example.com/': answer(207, principal('https://evil.example/me/')),
    'PROPFIND https://evil.example/': answer(207, principal('/me/')),
  }
  const { list, asked } = server(routes)
  assert.equal((await list('https://cloud.example.com')).result, 'refused')
  assert.deepEqual(asked.filter(request => request.url.startsWith('https://evil')), [])
})

test('tries a wrong password once, so a server doesn’t lock the account', async () => {
  const { list, asked } = server({ 'PROPFIND https://caldav.icloud.com/.well-known/caldav': signInFirst(), 'PROPFIND https://caldav.icloud.com/': signInFirst() })
  assert.deepEqual(await list('https://caldav.icloud.com'), { result: 'rejected' })
  assert.equal(asked.length, 1)
})

test('says when the password is wrong, and when there is no calendar server', async () => {
  assert.deepEqual(await server({ 'PROPFIND https://caldav.icloud.com/.well-known/caldav': signInFirst(), 'PROPFIND https://caldav.icloud.com/': signInFirst() }).list('https://caldav.icloud.com'), { result: 'rejected' })
  const nothing = server({})
  assert.equal(await nothing.find('https://www.example.com'), false)
  assert.match((await nothing.list('https://www.example.com')).message, /calendar server/)
  const digest = server({ 'PROPFIND https://dav.example.com/.well-known/caldav': answer(401, '', { 'www-authenticate': 'Digest realm="x"' }) })
  assert.match((await digest.list('https://dav.example.com')).message, /doesn’t support/)
})

const code = `globalThis.__module = {
  catalog: async ctx => ctx.settings.calendars,
  refresh: async (ctx, [id]) => ctx.readCalendar(ctx.address('calendars', id), { start: '2026-12-22', end: '2026-12-29', zone: 'Asia/Singapore' }),
  invoke: async ctx => (await ctx.fetch(ctx.address('calendars', 'fam'))).status }`
const stops = []
after(() => { for (const stop of stops) stop() })
async function start(respond, more = {}) {
  const asked = []
  const runner = await startRunner({
    code, runtime, values: { calendars: JSON.stringify([account, family]) }, household: null, resolve: async () => ['8.8.8.8'],
    respond: async request => { asked.push(request); return respond(request) }, ...more,
  })
  stops.push(() => runner.stop())
  return { runner, asked }
}
const ics = (uid, ...lines) => ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', `UID:${uid}`, ...lines, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')
const event = (href, text) => item(href, `<c:calendar-data>${text}</c:calendar-data>`)

test('reads the asked dates of an account’s calendar', async () => {
  const { runner, asked } = await start(() => answer(207, xml(
    event('/1.ics', ics('1', 'SUMMARY:Swim &amp; lunch', 'DTSTART:20261223T020000Z', 'DTEND:20261223T030000Z')),
    event('/2.ics', `<![CDATA[${ics('2', 'SUMMARY:Piano', 'DTSTART;TZID=Asia/Singapore:20261201T170000', 'DURATION:PT1H', 'RRULE:FREQ=WEEKLY')}]]>`),
  )))
  assert.deepEqual((await runner.call('catalog', [])).value, [{ id: 'fam', label: 'Family', host: 'p42-caldav.icloud.com', account: 'acc', color: '#34C759' }])
  const { value } = await runner.call('refresh', [['fam']])
  assert.deepEqual(value.events.map(({ title, start }) => [title, start]), [['Piano', '2026-12-22T09:00:00.000Z'], ['Swim & lunch', '2026-12-23T02:00:00.000Z']])
  assert.equal(value.ok, true)
  assert.deepEqual([asked[0].method, asked[0].url, asked[0].headers.authorization, asked[0].headers.depth], ['REPORT', family.url, basic, '1'])
  assert.match(asked[0].body, /time-range start="20261221T000000Z" end="20261230T000000Z"/)
})

test('an account’s calendar with nothing on is empty, not broken', async () => {
  const { runner } = await start(() => answer(207, xml()))
  assert.deepEqual((await runner.call('refresh', [['fam']])).value.events, [])
})

test('the module can’t send its own requests to an account', async () => {
  const { runner, asked } = await start(() => answer(200))
  assert.match((await runner.call('invoke', [])).error, /readCalendar/)
  assert.equal(asked.length, 0)
})

test('a refused password is reported once and not tried again at once', async () => {
  const changes = []
  const refusedAccounts = new Map()
  let time = Date.parse('2026-12-22T00:00:00Z'), status = 401
  const { runner, asked } = await start(() => status === 401 ? signInFirst() : answer(207, xml()), { refusedAccounts, onAccounts: () => changes.push([...refusedAccounts.keys()]), now: () => time })
  const read = async () => (await runner.call('refresh', [['fam']])).value.status
  assert.equal(await read(), 401)
  assert.equal(await read(), 401)
  assert.equal(asked.length, 1)
  time += 16 * 60_000
  status = 207
  assert.equal(await read(), 200)
  assert.deepEqual(changes, [['calendars.acc'], []])
})

// Task lists on the same servers (HAK-779).
const chores = { id: 'todo', label: 'Chores', url: 'https://p42-caldav.icloud.com/123/calendars/chores/', account: 'acc', tasks: true }

test('offers task lists only where they are wanted, apart from a calendar at the same address', async () => {
  const both = '<c:supported-calendar-component-set><c:comp name="VEVENT"/><c:comp name="VTODO"/></c:supported-calendar-component-set>'
  const only = '<c:supported-calendar-component-set><c:comp name="VTODO"/></c:supported-calendar-component-set>'
  const routes = {}
  const cloud = server(routes)
  routes['PROPFIND https://cloud.example.com/dav/'] = ({ headers }) => answer(207, headers.depth === '0' ? home('/dav/') : xml(collection('/dav/personal/', 'Personal', both), collection('/dav/chores/', 'Chores', only)))
  const url = path => `https://cloud.example.com/dav/${path}/`
  assert.deepEqual((await cloud.list('https://cloud.example.com/dav/')).calendars, [{ label: 'Personal', url: url('personal') }])
  assert.deepEqual((await cloud.list('https://cloud.example.com/dav/', true)).calendars,
    [{ label: 'Personal', url: url('personal') }, { label: 'Personal', url: url('personal'), tasks: true }, { label: 'Chores', url: url('chores'), tasks: true }])
})

test('a calendar and the task list at its address are saved side by side', () => {
  const list = { ...family, id: 'fam2', tasks: true }
  const { values, issues } = save([account, family, list])
  assert.deepEqual(issues, [])
  assert.deepEqual(shownAddresses(values.calendars).map(({ id, tasks }) => [id, tasks]), [['fam', undefined], ['fam2', true]])
  assert.match(reason([account, list, { ...list, id: 'fam3' }]), /already/)
  // Only a server the Owner signed in to has tasks.
  assert.equal(JSON.parse(save([{ id: 'x', label: 'Link', url: 'https://example.com/a.ics', tasks: true }]).values.calendars)[0].tasks, undefined)
})

const taskCode = `globalThis.__module = {
  catalog: async () => [],
  refresh: async ctx => ctx.readTasks(ctx.address('calendars', 'todo')),
  calendar: async (ctx, key) => ctx.readTasks(ctx.address('calendars', key)),
  invoke: async (ctx, { id, done, key = 'todo' }) => ctx.setTaskDone(ctx.address('calendars', key), id, done) }`
const todoFile = (uid, ...lines) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VTODO', `UID:${uid}`, ...lines, 'END:VTODO', 'END:VCALENDAR', ''].join('\r\n')

/** A CalDAV server with one task list, which refuses to overwrite a file someone else changed. */
async function taskServer(files, more = {}) {
  const path = '/123/calendars/chores/'
  const kept = new Map(Object.entries(files).map(([name, text]) => [`${path}${name}`, { text, version: 1 }]))
  const state = { now: Date.parse('2026-12-28T04:00:00Z'), beforePut: () => {}, put: undefined, tag: 1 }
  const shown = (href, { text, version }) => item(href, `<d:getetag>"${version}"</d:getetag><c:calendar-data><![CDATA[${text}]]></c:calendar-data>`)
  const { runner, asked } = await start(({ method, url, headers, body }) => {
    const { pathname } = new URL(url)
    if (method === 'PROPFIND') return answer(207, xml(item(path, `<s:getctag xmlns:s="http://calendarserver.org/ns/">${state.tag}</s:getctag>`)))
    if (method === 'REPORT') {
      const [, one] = /<d:href>(.*?)<\/d:href>/.exec(body) ?? []
      return answer(207, xml(...[...kept].filter(([href]) => !one || href === one).map(([href, file]) => shown(href, file))))
    }
    state.beforePut(kept)
    const file = kept.get(pathname)
    if (state.put) return answer(state.put)
    if (headers['if-match'] !== `"${file.version}"`) return answer(412)
    kept.set(pathname, { text: body, version: file.version + 1 })
    state.tag++
    return answer(204)
  }, { code: taskCode, runtime: { ...runtime, actions: true }, values: { calendars: JSON.stringify([account, family, chores]) }, timeZone: 'Asia/Singapore', now: () => state.now, ...more })
  const read = async () => (await runner.call('refresh', [[]])).value
  return {
    runner, asked, state, text: name => kept.get(path + name).text, read,
    mark: async (id, done, key) => { const { value, error } = await runner.call('invoke', [{ id, done, key }]); return error ?? value },
    task: async title => (await read()).items.find(found => found.title === title && !found.done),
  }
}

test('reads a task list in its own order, with due dates the way the household has them', async () => {
  const { read, asked, state } = await taskServer({
    'b.ics': todoFile('b', 'CREATED:20261202T000000Z', 'SUMMARY:Call the\r\n  dentist', 'DUE;TZID=Europe/Berlin:20261228T090000'),
    'a.ics': todoFile('a', 'CREATED:20261201T000000Z', 'SUMMARY:Milk\\, 2 litres', 'DUE;VALUE=DATE:20261229'),
    'c.ics': todoFile('c', 'CREATED:20261203T000000Z', 'SUMMARY:Bins', 'STATUS:COMPLETED', 'COMPLETED:20261227T100000Z'),
    'old.ics': todoFile('old', 'SUMMARY:Old', 'STATUS:COMPLETED', 'COMPLETED:20261201T100000Z'),
    'no.ics': todoFile('no', 'SUMMARY:Never mind', 'STATUS:CANCELLED'),
  })
  const list = await read()
  assert.deepEqual([list.ok, list.open], [true, 2])
  assert.deepEqual(list.items.map(({ id, ...rest }) => rest), [
    { title: 'Milk, 2 litres', done: false, due: '2026-12-29', timed: false },
    { title: 'Call the dentist', done: false, due: '2026-12-28T16:00:00+08:00', timed: true },
    { title: 'Bins', done: true, due: null, timed: false, doneAt: '2026-12-27T18:00:00+08:00' },
  ])
  assert.equal(list.items.every(({ id }) => id.length <= 48), true)
  // Nothing changed, so the list isn't fetched again.
  asked.length = 0
  await read()
  assert.deepEqual(asked.map(({ method }) => method), ['PROPFIND'])
  state.tag++
  await read()
  assert.deepEqual(asked.map(({ method }) => method), ['PROPFIND', 'PROPFIND', 'REPORT'])
})

test('keeps to 80 tasks, those due first, and counts the rest', async () => {
  const { read } = await taskServer(Object.fromEntries(Array.from({ length: 120 }, (_, index) =>
    [`${index}.ics`, todoFile(String(index), `SUMMARY:Task ${index}`, `X-APPLE-SORT-ORDER:${index}`, ...index >= 100 ? ['DUE;VALUE=DATE:20261230'] : [])])))
  const { items, open } = await read()
  assert.deepEqual([items.length, open, items[0].title, items.at(-1).title], [80, 120, 'Task 0', 'Task 119'])
})

test('ticks a task off and back on, and leaves the rest of its file alone', async () => {
  const { mark, task, text, read, asked } = await taskServer({
    'milk.ics': todoFile('milk', 'SUMMARY:Milk', 'X-SHOP:Corner', 'STATUS:IN-PROCESS', 'PERCENT-COMPLETE:50', 'BEGIN:VALARM', 'STATUS:KEEP', 'TRIGGER:-PT15M', 'END:VALARM') })
  const { id } = await task('Milk')
  assert.deepEqual(await mark(id, true), { status: 204, ok: true })
  const put = asked.find(({ method }) => method === 'PUT')
  assert.deepEqual([put.headers['if-match'], put.headers.authorization], ['"1"', basic])
  assert.equal(text('milk.ics'), ['BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VTODO', 'LAST-MODIFIED:20261228T040000Z', 'STATUS:COMPLETED', 'COMPLETED:20261228T040000Z',
    'PERCENT-COMPLETE:100', 'UID:milk', 'SUMMARY:Milk', 'X-SHOP:Corner', 'BEGIN:VALARM', 'STATUS:KEEP', 'TRIGGER:-PT15M', 'END:VALARM', 'END:VTODO', 'END:VCALENDAR', ''].join('\r\n'))
  assert.deepEqual((await read()).items.map(item => [item.id, item.done]), [[id, true]])
  await mark(id, false)
  assert.match(text('milk.ics'), /STATUS:NEEDS-ACTION/)
  assert.doesNotMatch(text('milk.ics'), /COMPLETED/)
})

test('a repeating task goes on to its next date, and a second tap brings it back', async () => {
  const rule = 'RRULE:FREQ=WEEKLY;COUNT=5;BYDAY=MO'
  const { mark, task, text, read } = await taskServer({ 'bins.ics': todoFile('bins', 'SUMMARY:Bins', 'DTSTART;TZID=Asia/Singapore:20261214T070000', 'DUE;TZID=Asia/Singapore:20261214T080000', rule, 'EXDATE;TZID=Asia/Singapore:20270104T070000') })
  const first = await task('Bins')
  assert.equal(first.due, '2026-12-14T08:00:00+08:00')
  assert.equal((await mark(first.id, true)).ok, true)
  // It was two weeks late, and 4 January was taken out, so the next is 11 January: the last of the five.
  assert.match(text('bins.ics'), /DTSTART;TZID=Asia\/Singapore:20270111T070000\r\nDUE;TZID=Asia\/Singapore:20270111T080000\r\nRRULE:FREQ=WEEKLY;COUNT=1;BYDAY=MO/)
  assert.match(text('bins.ics'), /STATUS:NEEDS-ACTION/)
  const list = await read()
  assert.deepEqual([list.open, list.items.map(({ due, done }) => [due.slice(0, 10), done])], [1, [['2026-12-14', true], ['2027-01-11', false]]])
  assert.equal((await mark(first.id, false)).ok, true)
  assert.match(text('bins.ics'), /DTSTART;TZID=Asia\/Singapore:20261214T070000/)
  assert.match(text('bins.ics'), new RegExp(rule))
  assert.deepEqual((await read()).items.map(({ id, done }) => [id, done]), [[first.id, false]])
})

test('the last date of a repeating task is simply done', async () => {
  const { mark, task, text } = await taskServer({ 'x.ics': todoFile('x', 'SUMMARY:Pills', 'DUE;VALUE=DATE:20261228', 'RRULE:FREQ=DAILY;UNTIL=20261228') })
  await mark((await task('Pills')).id, true)
  assert.match(text('x.ics'), /STATUS:COMPLETED/)
})

test('never overwrites what someone else changed meanwhile', async () => {
  const { mark, task, text, state } = await taskServer({ 'milk.ics': todoFile('milk', 'SUMMARY:Milk') })
  const { id } = await task('Milk')
  let times = 1
  state.beforePut = kept => {
    if (!times--) return
    const [[href, { version }]] = kept
    kept.set(href, { text: todoFile('milk', 'SUMMARY:Oat milk'), version: version + 1 })
  }
  assert.equal((await mark(id, true)).ok, true)
  assert.match(text('milk.ics'), /STATUS:COMPLETED[^]*SUMMARY:Oat milk/)
})

test('says when a task is gone or the list is read-only, and writes nowhere else', async () => {
  const { mark, task, state, asked, runner } = await taskServer({ 'milk.ics': todoFile('milk', 'SUMMARY:Milk') })
  assert.deepEqual(await mark('nothing', true), { status: 404, ok: false })
  state.put = 403
  assert.deepEqual(await mark((await task('Milk')).id, true), { status: 403, ok: false })
  asked.length = 0
  assert.match(await mark('x', true, 'fam'), /Only a task list/)
  assert.match((await runner.call('calendar', ['fam'])).error, /Only a task list/)
  assert.equal(asked.length, 0)
  const outside = await start(() => answer(207, xml(event('https://evil.example/x.ics', todoFile('x', 'SUMMARY:X')))), { code: taskCode, runtime: { ...runtime, actions: true }, values: { calendars: JSON.stringify([account, chores]) } })
  const { items: [found] } = (await outside.runner.call('refresh', [[]])).value
  assert.match((await outside.runner.call('invoke', [{ id: found.id, done: true }])).error, /outside this calendar/)
  assert.equal(outside.asked.some(({ method }) => method === 'PUT'), false)
  const reader = await taskServer({}, { runtime })
  assert.match(await reader.mark('x', true), /runtime\.actions/)
})

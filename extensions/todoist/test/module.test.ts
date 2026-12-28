import assert from 'node:assert/strict'
import test from 'node:test'
import { ModuleError, startModule } from 'haku-sdk/testing'
import { createAccount, idOf } from '../src/account.ts'
import { dueDates, plain, report } from '../src/report.ts'
import { daily, fakeTodoist, project, task } from './fake-todoist.ts'

const root = new URL('..', import.meta.url).pathname
const now = '2026-12-28T04:00:00Z'
type Value = { open: number; items: { id: string; title: string; done: boolean; due: string | null; timed: boolean; doneAt?: string }[] }

async function start(t: { after: (stop: () => void) => void }, account: Omit<NonNullable<Parameters<typeof fakeTodoist>[0]>, 'now'> = {}, settings = { token: 'made-up' }) {
  let module: Awaited<ReturnType<typeof startModule>>
  const todoist = fakeTodoist({ ...account, now: () => Date.parse(now) })
  module = await startModule({ root, now, timeZone: 'Asia/Singapore', settings, respond: request => todoist.respond(request)! })
  t.after(() => module.stop())
  const read = async (key: string) => (await module.refresh([key]))[0]!.value as Value | null
  /** What a list shows once the answers Haku already has are too old. */
  const later = (key: string) => { module.advance(15_000); return read(key) }
  const tick = (item: string, done: boolean, key = 'home') => module.invoke({ key, capability: 'tasks.list.v1', action: 'setDone', args: { item, done } })
  return { module, todoist, read, later, tick }
}
const home = [project('home', 'Home')]
const titles = (value: Value | null) => value!.items.map(({ title }) => title)

test('every project is a list, the Inbox first and team projects last, after all tasks', async t => {
  const { module } = await start(t, { projects: [
    project('team', 'Launch', { workspace_id: '7' }), project('garden', 'Garden', { parent_id: 'home' }), project('work', 'Work', { child_order: 2 }),
    project('home', 'Home', { child_order: 1 }), project('inbox', 'Inbox', { inbox_project: true, child_order: 9 }), project('old', 'Old', { is_archived: true }),
  ] })
  assert.deepEqual((await module.catalog()).map(({ label }) => label), ['All tasks', 'Inbox', 'Home', 'Garden', 'Work', 'Launch'])
})

test('a list has its tasks in Todoist’s order, with due dates where the household is', async t => {
  const { module, read } = await start(t, {
    projects: home, sections: [{ id: 'later', section_order: 2, is_deleted: false }, { id: 'soon', section_order: 1, is_deleted: false }],
    tasks: [
      task('a', 'home', 'In later', { section_id: 'later' }), task('b', 'home', 'In soon', { section_id: 'soon', due: { date: '2026-12-29', is_recurring: false } }),
      task('c', 'home', 'Second', { child_order: 2, due: { date: '2026-12-28T09:00:00', is_recurring: false } }), task('d', 'home', '**First** [link](https://example.com/a)', { child_order: 1 }),
      task('e', 'home', 'Under first', { parent_id: 'd', due: { date: '2026-12-28T17:30:00.000000Z', timezone: 'Europe/London', is_recurring: false } }), task('f', 'home', '* A heading'),
    ],
  })
  await module.catalog()
  const value = await read('home')
  assert.deepEqual(value!.items.map(({ title, due, timed }) => [title, due, timed]), [
    ['First link', null, false], ['Under first', '2026-12-29T01:30:00+08:00', true], ['Second', '2026-12-28T09:00:00+08:00', true],
    ['In soon', '2026-12-29', false], ['In later', null, false],
  ])
  assert.equal(value!.open, 5)
})

test('all tasks leaves out what others have to do in a shared project', async t => {
  const { module, read } = await start(t, { projects: home, tasks: [
    task('a', 'home', 'Mine', { responsible_uid: 'me' }), task('b', 'home', 'Theirs', { responsible_uid: 'sam', child_order: 1 }), task('c', 'home', 'Anyone’s', { child_order: 2 }),
  ] })
  await module.catalog()
  assert.deepEqual(titles(await read('all')), ['Mine', 'Anyone’s'])
  assert.deepEqual(titles(await read('home')), ['Mine', 'Theirs', 'Anyone’s'])
})

test('reads everything once and then only what changed', async t => {
  const { module, todoist, later } = await start(t, { projects: home, tasks: [task('a', 'home', 'Bins')] })
  await module.catalog()
  await module.refresh()
  assert.deepEqual(todoist.syncs, ['*'])
  todoist.put(task('b', 'home', 'Added on a phone', { child_order: 1 }))
  assert.deepEqual(titles(await later('home')), ['Bins', 'Added on a phone'])
  todoist.put(task('a', 'home', 'Bins', { checked: true, completed_at: '2026-12-28T04:00:10Z' }))
  const value = await later('home')
  assert.deepEqual(value!.items.map(({ title, done, doneAt }) => [title, done, doneAt]), [['Added on a phone', false, undefined], ['Bins', true, '2026-12-28T04:00:10.000Z']])
  todoist.put(task('b', 'home', '', { is_deleted: true }))
  assert.deepEqual(titles(await later('home')), ['Bins'])
  assert.equal(todoist.syncs.filter(token => token === '*').length, 1)
})

test('a new project is listed, and one that is gone has nothing to show', async t => {
  const { module, todoist, later } = await start(t, { projects: [...home] })
  await module.catalog()
  todoist.putProject(project('trip', 'Trip'))
  todoist.putProject(project('home', 'Home', { is_deleted: true }))
  assert.equal(await later('home'), null)
  assert.deepEqual((await module.catalog()).map(({ label }) => label), ['All tasks', 'Trip'])
})

test('ticks a task and takes the tick back', async t => {
  const { module, todoist, read, tick } = await start(t, { projects: home, tasks: [task('a', 'home', 'Bins')] })
  await module.catalog()
  assert.equal(await tick('a', true), 'accepted')
  assert.deepEqual((await read('home'))!.items.map(({ id, done }) => [id, done]), [['a', true]])
  assert.equal(await tick('a', true), 'accepted')
  assert.equal(await tick('a', false), 'accepted')
  assert.deepEqual((await read('home'))!.items.map(({ id, done }) => [id, done]), [['a', false]])
  assert.deepEqual(todoist.commands.map(({ type, args }) => [type, args]), [['item_close', { id: 'a' }], ['item_uncomplete', { id: 'a' }]])
  assert.equal(await tick('gone', true), 'declined')
})

test('ticking a repeating task finishes that date only, and unticking moves it back', async t => {
  const due = daily('2026-12-28T20:00:00')
  const { module, todoist, read, later, tick } = await start(t, { projects: home, tasks: [task('a', 'home', 'Water the plants', { due })] })
  await module.catalog()
  const [{ id }] = (await read('home'))!.items as [Value['items'][number]]
  assert.equal(await tick(id, true), 'accepted')
  const after = (await read('home'))!
  assert.deepEqual(after.items.map(({ due, done }) => [due, done]), [['2026-12-29T20:00:00+08:00', false], ['2026-12-28T20:00:00+08:00', true]])
  assert.equal(after.open, 1)
  assert.notEqual(after.items[0]!.id, id)
  assert.equal(after.items[1]!.id, id)
  assert.equal(await tick(id, false), 'accepted')
  assert.deepEqual(todoist.commands.at(-1)!.args, { id: 'a', due, is_forward: 0 })
  assert.deepEqual((await later('home'))!.items.map(({ id, done }) => [id, done]), [[id, false]])
})

test('a tick Todoist refuses is declined and changes nothing', async t => {
  const { module, todoist, read, tick } = await start(t, { projects: home, tasks: [task('a', 'home', 'Bins')] })
  await module.catalog()
  todoist.items.delete('a')
  assert.equal(await tick('a', true), 'declined')
  assert.deepEqual((await read('home'))!.items.map(({ done }) => done), [false])
  assert.match(module.logs.at(-1)!.message, /Item not found/)
})

test('shows what was finished this week before Haku connected, and works without it', async t => {
  const { module, read } = await start(t, { projects: home, tasks: [task('b', 'home', 'Plants', { due: daily('2026-12-29') })], history: [
    task('a', 'home', 'Bins', { checked: true, completed_at: '2026-12-27T10:00:00Z' }),
    task('b', 'home', 'Plants', { checked: true, completed_at: '2026-12-28T01:00:00Z', due: daily('2026-12-28') }),
  ] })
  await module.catalog()
  assert.deepEqual((await read('home'))!.items.map(({ title, done }) => [title, done]), [['Plants', false], ['Bins', true]])
})

test('says when the token is wrong, and waits when Todoist asks it to', async t => {
  const wrong = await start(t, {}, { token: 'another' })
  await assert.rejects(wrong.module.catalog(), error => error instanceof ModuleError && error.keyRejected === 'Todoist doesn’t accept this API token.')

  const { module, todoist, later } = await start(t, { projects: home, tasks: [task('a', 'home', 'Bins')] })
  await module.catalog()
  todoist.status = 429
  await assert.rejects(later('home'), /too many requests/)
  todoist.status = 200
  const { length } = module.requests
  await assert.rejects(later('home'), /too many requests/)
  assert.equal(module.requests.length, length)
  module.advance(45_000)
  assert.deepEqual(titles(await later('home')), ['Bins'])
})

test('starts over when Todoist no longer knows the sync token', async t => {
  const { module, todoist, later } = await start(t, { projects: home, tasks: [task('a', 'home', 'Bins')] })
  await module.catalog()
  todoist.status = 400
  await assert.rejects(later('home'), /Todoist answered 400/)
  todoist.status = 200
  assert.deepEqual(titles(await later('home')), ['Bins'])
  assert.deepEqual(todoist.syncs, ['*', '*'])
})

test('2,000 tasks in 40 projects stay within a refresh’s time and size', async t => {
  const projects = Array.from({ length: 40 }, (_, index) => project(`p${index}`, `Project ${index}`, { child_order: index }))
  const tasks = Array.from({ length: 2000 }, (_, index) => task(`task${index}`, `p${index % 40}`, `**Task** ${index} with a [link](https://example.com/${index}) and a rather long name `.repeat(2), {
    child_order: index, due: index % 3 ? { date: new Date(Date.parse(now) + index * 3_600_000).toISOString().slice(0, 19), is_recurring: false } : null,
  }))
  const { module } = await start(t, { projects, tasks })
  assert.equal((await module.catalog()).length, 41)
  assert.equal((await module.refresh()).length, 41)
  t.diagnostic(JSON.stringify(module.calls))
})

test('a long list keeps what is due first, in its own order, and a week of finished tasks', () => {
  const account = createAccount(), at = Date.parse(now)
  const done = (id: string, days: number) => task(id, 'home', id, { checked: true, completed_at: new Date(at - days * 86_400_000).toISOString() })
  account.apply({ sync_token: '1', full_sync: true, projects: home, items: [
    ...Array.from({ length: 100 }, (_, index) => task(`t${index}`, 'home', `Task ${index}`, { child_order: index })),
    task('due', 'home', 'Due', { child_order: 200, due: { date: '2026-12-30', is_recurring: false } }), done('old', 8), ...Array.from({ length: 30 }, (_, index) => done(`d${index}`, index / 10)),
  ] }, at)
  const { items, open } = report(account, ['home'], dueDates({ date: () => '', midnight: date => `${date}T00:00:00Z` }))
  assert.deepEqual([open, items.length, items[0]!.id, items[59]!.id, items[60]!.id, items.at(-1)!.id], [101, 80, 't0', 'due', 'd0', 'd19'])
})

test('times keep their hour across a clock change', () => {
  const zone = (at: number) => new Date(at).toLocaleDateString('en-CA', { timeZone: 'Europe/London' })
  const midnight: Record<string, string> = { '2027-03-28': '2027-03-28T00:00:00Z', '2027-03-29': '2027-03-28T23:00:00Z' }
  const dates = dueDates({ date: zone, midnight: date => midnight[date]! })
  const due = (date: string) => dates({ date, is_recurring: false }).due
  assert.deepEqual([due('2027-03-28T00:30:00'), due('2027-03-28T09:00:00'), due('2027-03-28T08:00:00Z')], ['2027-03-28T00:30:00+00:00', '2027-03-28T09:00:00+01:00', '2027-03-28T09:00:00+01:00'])
  assert.deepEqual([due('soon'), dates(null).due], [null, null])
})

test('names lose their Markdown but not their text', () => {
  assert.deepEqual(['Buy *two* `eggs`', 'read snake_case_names', '2 * 3 * 4', '__Call__ ~~Sam~~ [Ana](tel:123)', '[ ] box'].map(plain),
    ['Buy two eggs', 'read snake_case_names', '2 * 3 * 4', 'Call Sam Ana', '[ ] box'])
  assert.ok(plain('😀'.repeat(80)).length <= 120)
  assert.ok(idOf(task('6X7rM8997g3RQmvh', 'home', '', { due: daily('2026-12-28T20:00:00.000000Z') })).length <= 48)
})

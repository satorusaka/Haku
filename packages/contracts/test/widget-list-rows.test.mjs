import assert from 'node:assert/strict'
import test from 'node:test'
import { button, fitList, input, pager, repeatList, stack, text, toggle, widget } from '../../sdk/src/widgets/index.ts'
import { placedGrants, standardRegistry, validateManifest } from '../src/widgets/index.ts'

const string = maxLength => ({ type: 'string', maxLength })
const capability = { report: { type: 'object', required: ['items'], properties: { items: { type: 'array', maxItems: 40, items: { type: 'object', required: ['id', 'name', 'size', 'ready', 'long', 'note'],
  properties: { id: string(64), name: string(64), size: { type: 'integer' }, ready: { type: 'boolean' }, long: string(400), note: { ...string(64), nullable: true } } } } } },
actions: { update: { args: { type: 'object', required: ['container'], properties: { container: string(64), force: { type: 'boolean' } } } }, updateAll: { args: { type: 'object', required: [], properties: {} } } } }
const registry = { ...standardRegistry, 'demo.updates.v1': capability }
const updates = input('updates', 'demo.updates.v1'), other = input('other', 'demo.updates.v1')
const update = (args, source = updates) => button(undefined, source.action('update'), { label: 'Update', shape: 'pill', size: 'small', icon: 'download', args })
const list = (row, options = {}) => fitList(updates.field('items'), { limit: 40, key: item => item.id, overflow: 'page', row: item => stack({ axis: 'horizontal' }, text(item.name), row(item)), ...options })
const tile = (...children) => widget('demo.rows', '1.0.0', 'Rows', [updates, other], { '4x4': stack({ axis: 'vertical', fill: true }, ...children) })
const codes = (...children) => validateManifest(tile(...children), registry).map(issue => issue.code)

test('a keyed list may hold buttons whose arguments read their row (HAK-616)', () => {
  const manifest = tile(list(item => update({ container: item.id, force: true })))
  assert.deepEqual(validateManifest(manifest, registry), [])
  assert.deepEqual(manifest.layouts[0].root.children[0].key, { ref: '$item.id' })
  // Fitted lists that say "N more" may hold them too, and publishing grants the action.
  assert.deepEqual(codes(list(item => update({ container: item.id }), { overflow: undefined })), [])
  assert.deepEqual(placedGrants(manifest, ['4x4'], registry), { updates: ['update'] })
})

test('a row button needs a key, a list that stays still, and its own input (HAK-616)', () => {
  const row = item => update({ container: item.id })
  assert.deepEqual(codes(list(row, { key: undefined })), ['LIST_KEY'])
  assert.deepEqual(codes(list(row, { overflow: 'scroll' })), ['LIST_CONTROL'])
  assert.deepEqual(codes(list(item => update({ container: item.id }, other))), ['ACTION_INPUT'])
  assert.deepEqual(codes(repeatList(updates.field('items'), { limit: 4, item: row })), ['NESTED_CONTROL'])
  for (const key of ['ready', 'note', 'long']) assert.ok(codes(list(row, { key: item => item[key] })).includes('LIST_KEY') || key === 'ready', key)
  assert.deepEqual(codes(list(row, { key: item => item.ready })), ['FIELD_TYPE'])
})

test('row arguments must fit the action (HAK-616)', () => {
  assert.deepEqual(codes(list(item => update({ container: item.size }))), ['FIELD_TYPE'])
  assert.deepEqual(codes(list(item => update({ container: item.nope }))), ['FIELD_MISSING'])
  assert.deepEqual(codes(list(item => update({ force: item.ready }))), ['ACTION_ARGUMENT'])
  assert.deepEqual(codes(list(item => update({ container: item.id, extra: item.id }))), ['ACTION_ARGUMENT'])
  assert.deepEqual(codes(list(() => update({ container: updates.field('items') }))), ['ACTION_ARGUMENT'])
  // Outside a list there is no row to read.
  assert.deepEqual(codes(update({ container: { ref: '$item.id' } })), ['ACTION_ARGUMENT'])
})

test('a paged list is plain, and a pager turns the one paged list of its layout (HAK-616)', () => {
  const row = item => text(item.name)
  assert.deepEqual(codes(pager(), list(row)), [])
  assert.deepEqual(codes(pager({ count: false }), list(row)), [])
  assert.deepEqual(codes(pager()), ['PAGER_LIST'])
  assert.deepEqual(codes(pager(), list(row, { overflow: 'scroll' })), ['PAGER_LIST'])
  assert.deepEqual(codes(pager(), list(row), list(row)), ['PAGER_LIST'])
  assert.deepEqual(codes(pager(), pager(), list(row)), ['PAGER_LIST'])
  assert.deepEqual(codes(list(() => pager())), ['NESTED_CONTROL'])
  assert.deepEqual(codes(list(row, { remainder: () => text('More') })), ['LIST_PAGE'])
})

// HAK-735: switches on rows, rows that linger, rows that wrap.
const tasks = { ...registry, 'demo.tasks.v1': { report: { type: 'object', required: ['items', 'every'], properties: { every: { type: 'boolean' }, items: { type: 'array', maxItems: 40,
  items: { type: 'object', required: ['id', 'done', 'rank'], properties: { id: string(64), done: { type: 'boolean' }, rank: { type: 'integer' } } } } } },
actions: { setDone: { args: { type: 'object', required: ['item', 'done'], properties: { item: string(64), done: { type: 'boolean' }, quiet: { type: 'boolean' } } } } } } }
const todo = input('updates', 'demo.tasks.v1')
const done = (args, options = {}) => item => toggle(item.done, todo.action('setDone'), { label: 'Done', arg: 'done', ...(args ? { args: args(item) } : {}), style: () => text('Done'), ...options })
const todos = (row, options = {}) => fitList(todo.field('items'), { limit: 40, key: item => item.id, row: item => stack({ axis: 'vertical' }, row(item)), ...options })
const todoCodes = (...children) => validateManifest(widget('demo.todo', '1.0.0', 'To-do', [todo], { '4x4': stack({ axis: 'vertical', fill: true }, ...children) }), tasks).map(issue => issue.code)

test('a row may hold a switch that says which row it is for (HAK-735)', () => {
  const mine = done(item => ({ item: item.id }))
  assert.deepEqual(todoCodes(todos(mine)), [])
  assert.deepEqual(todoCodes(todos(done(item => ({ item: item.id, quiet: false })))), [])
  assert.deepEqual(todoCodes(todos(mine, { key: undefined })), ['LIST_KEY'])
  assert.deepEqual(todoCodes(todos(mine, { overflow: 'scroll' })), ['LIST_CONTROL'])
  assert.deepEqual(todoCodes(todos(done())), ['ACTION_ARGUMENT'], 'the command needs its row')
  assert.deepEqual(todoCodes(todos(done(item => ({ item: item.rank })))), ['FIELD_TYPE'])
  assert.deepEqual(todoCodes(todos(done(item => ({ item: item.id, extra: 1 })))), ['ACTION_ARGUMENT'])
  assert.deepEqual(todoCodes(todos(done(item => ({ item: item.id, done: true })))), ['ACTION_ARGUMENT'], 'the switch sends its own value')
  // Outside a list, literals only.
  const alone = args => toggle(todo.field('every'), todo.action('setDone'), { label: 'All', arg: 'done', args, style: () => text('All') })
  assert.deepEqual(todoCodes(alone({ item: 'all' })), [])
  assert.deepEqual(todoCodes(alone({ item: { ref: '$item.id' } })), ['ACTION_ARGUMENT'])
})

test('lingering needs a key and a filter, and rows that wrap take a plain list (HAK-735)', () => {
  const row = item => text(item.id), open = item => [{ field: item.done, equals: false }]
  assert.deepEqual(todoCodes(todos(row, { filter: open, linger: 2 })), [])
  assert.deepEqual(todoCodes(todos(row, { linger: 2 })), ['LIST_LINGER'])
  assert.deepEqual(todoCodes(todos(row, { filter: open, linger: 2, key: undefined })), ['LIST_LINGER'])
  assert.deepEqual(todoCodes(todos(row, { filter: open, linger: 11 })), ['INVALID_SHAPE'])
  assert.deepEqual(todoCodes(todos(row, { flow: 'wrap', gap: 8 })), [])
  assert.deepEqual(todoCodes(todos(row, { flow: 'wrap', overflow: 'page' })), ['LIST_FLOW'])
  assert.deepEqual(todoCodes({ ...todos(row), gap: 8 }), ['LIST_FLOW'])
})

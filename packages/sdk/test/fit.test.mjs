// What the fit check says about layouts that go wrong, in a real browser (HAK-624, HAK-627, HAK-628).
import assert from 'node:assert/strict'
import test from 'node:test'
import { v2CapabilityRegistry } from '@haku/contracts'
import { standardRegistry } from '@haku/contracts/widgets'
import { defineCapability } from '../src/extension.ts'
import { caption, columns, fitList, frame, icon, image, input, modify, preview, repeatList, stack, text, widget } from '../src/widgets/index.ts'
import { checkFits, describeProblem, groupFindings } from '../src/widgets/fit/fit.ts'

const shelf = defineCapability({
  name: 'demo.shelf.v1', actions: {}, report: { type: 'object', required: ['items'], properties: { items: { type: 'array', maxItems: 20, items: {
    type: 'object', required: ['title', 'poster'], properties: { title: { type: 'string', maxLength: 120 }, poster: { type: 'string', maxLength: 300, format: 'picture', nullable: true } },
  } } } },
})
const registry = { ...v2CapabilityRegistry([shelf]), ...standardRegistry }
const items = input('shelf', shelf.name).field('items')
const poster = item => image(item.poster, icon('movie'), 'Poster', 2 / 3)
const line = (item, role = 'body') => text(item.title, role, { lines: 1 })

/** A widget whose content sits under a caption in a stack that isn't stretched. */
const draws = (name, content, sizes, options = {}) => JSON.parse(JSON.stringify(preview(
  widget(`demo.${name}`, '1.0.0', name, [input('shelf', shelf.name)], Object.fromEntries(sizes.map(size =>
    [size, stack({ axis: 'vertical', fill: true, ...options }, caption('Shelf'), content)]))),
  { reports: { shelf: { items: ['One', 'Two', 'Three'].map(title => ({ title, poster: null })) } } })))

/** The findings, or undefined when there is no browser to check with. In CI there must be one. */
async function findings(t, ...widgets) {
  try { return await checkFits(widgets, registry) } catch (error) {
    if (process.env.CI || !/Executable doesn't exist|chrome|browser/i.test(String(error?.message))) throw error
    t.skip('No Chromium to check fit with.')
  }
}
const problems = found => groupFindings(found).map(({ key, status, path }) => `${key} ${status} ${path}`)

test('a row of pictures with titles draws in columns, with or without a frame', { timeout: 120_000 }, async t => {
  const shelfOf = item => columns(items, { limit: 4, minWidth: 60, gap: 8, item })
  const sizes = ['4x2', '6x2', '6x4']
  const found = await findings(t,
    draws('plain', shelfOf(item => stack({ axis: 'vertical', gap: 4 }, poster(item), line(item, 'caption'))), sizes),
    draws('framed', shelfOf(item => stack({ axis: 'vertical', gap: 4 }, modify(poster(item), frame({ width: 'fill' })), line(item, 'caption'))), sizes),
    draws('bare', shelfOf(poster), sizes))
  if (found) assert.deepEqual(problems(found), [])
})

test('a picture with no room left is reported, once, with where it is', { timeout: 120_000 }, async t => {
  // A row of stacks sized by their content: a picture has no width of its own to give its stack.
  const lost = draws('lost', repeatList(items, { limit: 3, axis: 'horizontal', item: item => stack({ axis: 'vertical' }, poster(item)) }), ['4x2'])
  const found = await findings(t, lost)
  if (!found) return
  const [problem, ...more] = groupFindings(found)
  assert.deepEqual(more, [])
  assert.ok(problem.count > 10 && problem.count === found.length)
  assert.equal(problem.status, 'CONTENT_COLLAPSED')
  const lines = describeProblem(problem, lost, 'src/widget.ts:12:3')
  assert.equal(lines[0], 'demo.lost, 4x2 layout: the image is drawn at 0×0 px, too small to see')
  assert.equal(lines[1], 'src/widget.ts:12:3')
  assert.match(lines[2], /^Worst at 4x2 on .+ at \d+%, interactive, with the preview’s data\. \d+ more sizes and states show it$/)
  assert.equal(lines[3], '/layouts/0/root/children/1/item/children/0 (CONTENT_COLLAPSED)')
})

test('a list takes the width its stack offers, so long rows end in an ellipsis', { timeout: 120_000 }, async t => {
  const two = item => stack({ axis: 'vertical' }, line(item), line(item, 'caption'))
  const beside = item => stack({ axis: 'horizontal', gap: 6 }, icon('bolt'), line(item))
  const sizes = ['2x2', '4x4']
  const found = await findings(t,
    draws('stacked', fitList(items, { limit: 8, row: two }), sizes), draws('beside', fitList(items, { limit: 8, row: beside }), sizes),
    draws('words', fitList(items, { limit: 8, row: item => line(item) }), sizes), draws('centred', fitList(items, { limit: 8, row: two }), sizes, { align: 'center' }),
    draws('scrolls', fitList(items, { limit: 8, row: two, overflow: 'scroll' }), sizes), draws('repeats', repeatList(items, { limit: 2, item: two }), ['4x4']))
  if (found) assert.deepEqual(problems(found), [])
})

test('one mistake at many sizes is one problem, with its worst case', () => {
  const at = (screen, over, more = {}) => ({ key: 'demo.a', footprint: '4x2', screen, orientation: 'landscape', displayZoom: 100, variant: 'interactive', data: 'long',
    status: 'REQUIRED_OVERFLOW', path: '/layouts/0/root', available: { width: 200, height: 100 }, required: { width: 200 + over, height: 100 }, ...more })
  const grouped = groupFindings([at('A', 4), at('B', 40), at('C', 12), at('A', 90, { path: '/layouts/1/root' }), at('A', 1, { key: 'demo.b' })])
  assert.deepEqual(grouped.map(({ key, path, count, worst }) => [key, path, count, worst.screen]),
    [['demo.a', '/layouts/1/root', 1, 'A'], ['demo.a', '/layouts/0/root', 3, 'B'], ['demo.b', '/layouts/0/root', 1, 'A']])
  assert.deepEqual(describeProblem(grouped[1]), ['demo.a, 4x2 layout: the element is 40 px too wide',
    'Worst at 4x2 on B landscape at 100%, interactive, with its longest text. 2 more sizes and states show it', '/layouts/0/root (REQUIRED_OVERFLOW)'])
})

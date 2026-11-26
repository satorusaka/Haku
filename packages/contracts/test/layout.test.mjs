import assert from 'node:assert/strict'
import test from 'node:test'
import { builtinLight, publishedDisplaySchema, widgetDefinitionSchema } from '@haku/contracts'
import published from './fixtures/display.json' with { type: 'json' }

const fixture = { ...published, definitions: [builtinLight] }

function withPlacement(changes, second = false) {
  const display = structuredClone(fixture)
  const page = display.config.pages[0]
  const placements = page.layouts.landscape.placements
  if (second) {
    const id = 'another-widget'
    page.widgets.push({ ...page.widgets[0], id })
    placements.push({ ...placements[0], ...changes, instanceId: id })
  } else {
    Object.assign(placements[0], changes)
  }
  return display
}

const placementPath = ['config', 'pages', 0, 'layouts', 'landscape', 'placements']

function rejectsPlacement(input, path, message) {
  const result = publishedDisplaySchema.safeParse(input)
  assert.equal(result.success, false)
  const issue = result.error.issues.find((issue) => JSON.stringify(issue.path) === JSON.stringify(path))
  assert.match(issue?.message ?? '', message)
}

test('accepts the fixture and preserves an isolated placement at the right and bottom edges', () => {
  assert.deepEqual(publishedDisplaySchema.parse(fixture), fixture)
  const input = withPlacement({ col: 8, row: 4 }, true)
  const actual = publishedDisplaySchema.parse(input).config.pages[0].layouts.landscape.placements
  assert.deepEqual(actual, input.config.pages[0].layouts.landscape.placements)
})

test('allows adjacent placements that share only an edge', () => {
  assert.equal(publishedDisplaySchema.safeParse(withPlacement({ col: 2 }, true)).success, true)
})

test('rejects a footprint the definition does not declare', () => {
  rejectsPlacement(withPlacement({ cols: 1 }), [...placementPath, 0], /footprint/)
})

test('rejects placements beyond the right or bottom edge', () => {
  for (const change of [{ col: 9 }, { row: 5 }]) {
    rejectsPlacement(withPlacement(change), [...placementPath, 0], /outside the grid/)
  }
})

test('rejects negative and fractional coordinates', () => {
  rejectsPlacement(withPlacement({ col: -1 }), [...placementPath, 0, 'col'], /invalid|expected/i)
  rejectsPlacement(withPlacement({ row: 0.5 }), [...placementPath, 0, 'row'], /invalid|expected/i)
})

test('rejects placements that overlap even by one cell', () => {
  rejectsPlacement(withPlacement({ col: 1, row: 1 }, true), [...placementPath, 1], /overlaps/)
})

test('rejects unsupported node references and oversized presentation trees', () => {
  const [definition] = fixture.definitions
  const text = { type: 'text', setting: 'label' }
  const tooDeep = Array.from({ length: 8 }).reduce((child) => ({ type: 'stack', children: [child] }), text)
  const tooWide = { type: 'stack', children: Array.from({ length: 32 }, () => text) }
  for (const root of [{ type: 'html' }, { type: 'powerControl', input: 'light', action: 'toggle' }, tooDeep, tooWide]) {
    assert.equal(widgetDefinitionSchema.safeParse({ ...definition, root }).success, false)
  }
})

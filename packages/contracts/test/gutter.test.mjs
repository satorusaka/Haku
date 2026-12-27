import test from 'node:test'
import assert from 'node:assert/strict'
import { availableZooms, generateGrid, gridGapCssPx, gridPitch, gridRect, gutterSteps, isGeneratedGrid, targetFloor, v1DisplaySettingsSchema, withGutter } from '../src/index.ts'
import { widgetGridScale } from '../src/widgets/index.ts'

// A display's Gutters setting (ADR-028): it changes how a page's grid draws, never the grid itself.
const screens = [[800, 480], [480, 800], [1024, 600], [1180, 820], [1920, 1080]]
const grids = screens.flatMap(([widthCssPx, heightCssPx]) => availableZooms({ widthCssPx, heightCssPx }).map(zoom => generateGrid({ widthCssPx, heightCssPx }, zoom)))

test('the standard gutter draws the stored grid as it is', () => {
  for (const grid of grids) assert.equal(withGutter(grid, 8), grid)
  assert.equal(v1DisplaySettingsSchema.parse({}).gutter, 8)
  for (const gutter of gutterSteps) assert.equal(v1DisplaySettingsSchema.parse({ gutter }).gutter, gutter)
  for (const gutter of [0, 6, 28]) assert.throws(() => v1DisplaySettingsSchema.parse({ gutter }))
})

test('a gutter keeps the cells and fills the screen, with an even edge', () => {
  for (const grid of grids) for (const gutter of gutterSteps) {
    const drawn = withGutter(grid, gutter)
    assert.deepEqual([drawn.cols, drawn.rows, drawn.zoom], [grid.cols, grid.rows, grid.zoom])
    assert.equal(drawn.paddingCssPx, drawn.gapCssPx + 4)
    const first = gridRect(drawn, { col: 0, row: 0, cols: 1, rows: 1 }), second = gridRect(drawn, { col: 1, row: 0, cols: 1, rows: 1 })
    assert.ok(Math.abs(second.x - first.x - first.width - drawn.gapCssPx) < 1e-6)
    const all = gridRect(drawn, { col: 0, row: 0, cols: drawn.cols, rows: drawn.rows })
    assert.ok(Math.abs(all.x * 2 + all.width - drawn.widthCssPx) < 1e-6)
  }
  assert.equal(withGutter(generateGrid({ widthCssPx: 800, heightCssPx: 480 }), 16).gapCssPx, 16)
})

test('a wide gutter stops where a one-cell tile would drop under the touch target', () => {
  for (const grid of grids) {
    const { width, height } = gridRect(withGutter(grid, 24), { col: 0, row: 0, cols: 1, rows: 1 })
    assert.ok(Math.min(width, height) >= targetFloor, `${grid.widthCssPx} × ${grid.heightCssPx} at ${grid.zoom}%`)
  }
  const small = withGutter(generateGrid({ widthCssPx: 800, heightCssPx: 480 }, 75), 24)
  assert.ok(small.gapCssPx > gridGapCssPx && small.gapCssPx < 24)
})

test('every tile keeps at least the room its layout was checked with at the scale it draws at', () => {
  for (const grid of grids) for (const gutter of gutterSteps) {
    const drawn = withGutter(grid, gutter)
    assert.ok(widgetGridScale(drawn) <= widgetGridScale(grid) * 1.02)
    for (const cells of [1, 2, 4]) {
      if (cells > drawn.cols || cells > drawn.rows) continue
      const { width, height } = gridRect(drawn, { col: 0, row: 0, cols: cells, rows: cells })
      assert.ok(Math.sqrt((width + drawn.gapCssPx) * (height + drawn.gapCssPx)) - drawn.gapCssPx >= cells * gridPitch(drawn) - gridGapCssPx - 1e-6)
    }
  }
  assert.ok(isGeneratedGrid(grids[0]))
})

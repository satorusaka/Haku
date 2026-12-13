import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  availableZooms, displayZooms, generateGrid, gridRect, isGeneratedGrid, referenceProfile, v1PublicationIssues,
} from '@haku/contracts'

const grid = (widthCssPx, heightCssPx, zoom) => {
  const profile = generateGrid({ widthCssPx, heightCssPx }, zoom)
  return profile && `${profile.cols}x${profile.rows}`
}

test('the reference screen keeps its 10 × 6 grid at 100%', () => {
  assert.deepEqual(generateGrid({ widthCssPx: 800, heightCssPx: 480 }), referenceProfile)
  assert.ok(isGeneratedGrid(referenceProfile))
  assert.ok(isGeneratedGrid({ ...referenceProfile, zoom: undefined }), 'a profile saved before zoom means 100%')
})

test('zoom changes the grid on common screens (ADR-028)', () => {
  const expected = {
    '800x480': ['13x8', '10x6', '8x5', '7x4', '5x3'],
    '480x800': ['8x13', '6x10', '5x8', '4x7', '3x5'],
    '1024x600': ['17x10', '12x7', '10x6', '9x5', '7x4'],
    '1280x800': ['21x13', '16x10', '13x8', '11x7', '8x5'],
    '1920x1080': ['32x18', '25x14', '20x11', '16x9', '12x7'],
    '2560x1440': [null, '32x18', '25x14', '22x12', '16x9'],
  }
  for (const [screen, grids] of Object.entries(expected)) {
    const [width, height] = screen.split('x').map(Number)
    assert.deepEqual(displayZooms.map(zoom => grid(width, height, zoom)), grids, screen)
  }
})

test('generated cells stay near square and use the fixed spacing', () => {
  for (const [width, height] of [[800, 480], [1024, 600], [1366, 768], [1920, 1080], [1080, 1920], [600, 1024]]) {
    for (const zoom of availableZooms({ widthCssPx: width, heightCssPx: height })) {
      const profile = generateGrid({ widthCssPx: width, heightCssPx: height }, zoom)
      assert.equal(profile.paddingCssPx, 12)
      assert.equal(profile.gapCssPx, 8)
      const cell = gridRect(profile, { col: 0, row: 0, cols: 1, rows: 1 })
      const ratio = cell.width / cell.height
      assert.ok(ratio > 0.9 && ratio < 1.1, `${width}×${height} at ${zoom}%: ${cell.width}×${cell.height}`)
      const last = gridRect(profile, { col: profile.cols - 1, row: profile.rows - 1, cols: 1, rows: 1 })
      assert.ok(Math.abs(last.x + last.width + 12 - width) < 1e-6 && Math.abs(last.y + last.height + 12 - height) < 1e-6)
    }
  }
})

test('zoom steps past 40 cells are unavailable, and tiny screens have no grid', () => {
  assert.deepEqual(availableZooms({ widthCssPx: 2560, heightCssPx: 1440 }), [100, 125, 150, 200])
  assert.equal(generateGrid({ widthCssPx: 30, heightCssPx: 30 }, 200), null)
})

test('publishing rejects a grid that is not the generated one, but published revisions still run', () => {
  const page = { id: 'home', name: 'Home', background: null, widgets: [], layouts: { landscape: { type: 'grid', placements: [] } } }
  const config = (profile) => ({ formatVersion: 1, defaultOrientation: 'landscape', profiles: { landscape: profile }, pages: [page], pageOrder: ['home'], homePageId: 'home' })
  const legacy = config({ cols: 20, rows: 20, widthCssPx: 1920, heightCssPx: 1080, paddingCssPx: 10, gapCssPx: 3 })
  assert.deepEqual(v1PublicationIssues(legacy, true).map(issue => [issue.path, issue.code]), [['/configuration/profiles/landscape', 'GRID_MISMATCH']])
  assert.deepEqual(v1PublicationIssues(legacy), [])
  assert.deepEqual(v1PublicationIssues(config(generateGrid({ widthCssPx: 1920, heightCssPx: 1080 }, 150)), true), [])
})

test('tiles draw on whole pixels, edge to edge with the exact grid', async () => {
  const { gridPixelRect } = await import('@haku/contracts')
  const profile = generateGrid({ widthCssPx: 1366, heightCssPx: 990 }, 150)
  for (let col = 0; col < profile.cols; col++) {
    for (let row = 0; row < profile.rows; row++) {
      const placement = { col, row, cols: Math.min(2, profile.cols - col), rows: Math.min(2, profile.rows - row) }
      const exact = gridRect(profile, placement)
      const snapped = gridPixelRect(profile, placement)
      for (const value of Object.values(snapped)) assert.ok(Number.isInteger(value))
      assert.ok(Math.abs(snapped.x - exact.x) <= 0.5 && Math.abs(snapped.y - exact.y) <= 0.5)
      assert.ok(Math.abs(snapped.x + snapped.width - (exact.x + exact.width)) <= 0.5)
      assert.ok(Math.abs(snapped.y + snapped.height - (exact.y + exact.height)) <= 0.5)
    }
  }
  // The last column still ends one padding from the screen's edge.
  const last = gridPixelRect(profile, { col: profile.cols - 1, row: 0, cols: 1, rows: 1 })
  assert.equal(last.x + last.width, 1366 - 12)
})

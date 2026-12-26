import assert from 'node:assert/strict'
import test from 'node:test'
import { generateGrid, remapPlacements, switchedProfile, withProfile } from '../src/index.ts'

const grid = (cols, rows) => ({ cols, rows, widthCssPx: 800, heightCssPx: 480, paddingCssPx: 12, gapCssPx: 8 })
const at = (instanceId, col, row, cols = 2, rows = 2) => ({ instanceId, col, row, cols, rows })

test('a recalibrated layout keeps footprints and scales positions with the grid', () => {
  const { placements, unplaced } = remapPlacements([at('a', 0, 0, 4, 2), at('b', 8, 4)], grid(10, 6), grid(12, 7))
  assert.deepEqual(placements, [at('a', 0, 0, 4, 2), at('b', 10, 5)])
  assert.deepEqual(unplaced, [])
})

test('without a previous grid, or with the same one, positions stay', () => {
  assert.deepEqual(remapPlacements([at('a', 3, 1)], undefined, grid(12, 7)).placements, [at('a', 3, 1)])
  assert.deepEqual(remapPlacements([at('a', 3, 1)], grid(12, 7), grid(12, 7)).placements, [at('a', 3, 1)])
})

test('a clash takes the nearest free spot, and only a widget with no room left is unplaced', () => {
  // Shrinking 10×6 to 5×3 rounds both widgets onto the same cells; the second moves beside the first.
  const shrunk = remapPlacements([at('a', 0, 0), at('b', 1, 1)], grid(10, 6), grid(5, 3))
  assert.deepEqual(shrunk.placements, [at('a', 0, 0), at('b', 2, 1)])
  const full = remapPlacements([at('a', 0, 0, 4, 2), at('b', 4, 0, 4, 2), at('wide', 0, 2, 8, 2)], grid(8, 4), grid(4, 2))
  assert.deepEqual(full.placements, [at('a', 0, 0, 4, 2)])
  assert.deepEqual(full.unplaced, ['b', 'wide'])
})

test('withProfile remaps every page for the orientation and sets the first default', () => {
  const configuration = {
    formatVersion: 1, defaultOrientation: 'landscape', profiles: {}, pageOrder: ['p'], homePageId: 'p',
    pages: [{ id: 'p', name: 'Home', background: null, widgets: [], layouts: { landscape: { type: 'grid', placements: [at('a', 1, 1)] } } }],
  }
  const profile = generateGrid({ widthCssPx: 600, heightCssPx: 1024 })
  const { configuration: next, unplaced } = withProfile(configuration, 'portrait', profile)
  assert.equal(next.defaultOrientation, 'portrait')
  assert.deepEqual(next.profiles.portrait, profile)
  assert.deepEqual(next.pages[0].layouts.portrait, { type: 'grid', placements: [] })
  assert.deepEqual(next.pages[0].layouts.landscape.placements, [at('a', 1, 1)])
  assert.equal(unplaced, 0)
})

test('switchedProfile moves every page to the other orientation and drops the old one', () => {
  const landscape = generateGrid({ widthCssPx: 1280, heightCssPx: 800 })
  const configuration = {
    formatVersion: 1, defaultOrientation: 'landscape', profiles: { landscape }, pageOrder: ['p'], homePageId: 'p',
    pages: [{ id: 'p', name: 'Home', background: null, widgets: [],
      layouts: { landscape: { type: 'grid', placements: [at('a', 0, 0), at('b', landscape.cols - 2, 0)] } } }],
  }
  const portrait = generateGrid({ widthCssPx: 800, heightCssPx: 1280 })
  const { configuration: next, unplaced } = switchedProfile(configuration, 'portrait', portrait)
  assert.equal(next.defaultOrientation, 'portrait')
  assert.deepEqual(next.profiles, { portrait })
  assert.deepEqual(Object.keys(next.pages[0].layouts), ['portrait'])
  // Positions scale with the grid, so the right-hand widget stays at the right edge.
  assert.deepEqual(next.pages[0].layouts.portrait.placements, [at('a', 0, 0), at('b', portrait.cols - 2, 0)])
  assert.equal(unplaced, 0)
})

test('a second orientation starts from the first one, so it never publishes blank', () => {
  const landscape = generateGrid({ widthCssPx: 1280, heightCssPx: 800 })
  const configuration = {
    formatVersion: 1, defaultOrientation: 'landscape', profiles: { landscape }, pageOrder: ['p'], homePageId: 'p',
    pages: [{ id: 'p', name: 'Home', background: null, widgets: [], layouts: { landscape: { type: 'grid',
      placements: [at('a', 0, 0), at('b', landscape.cols - 2, 0), at('wide', 0, 4, landscape.cols, 2)] } } }],
  }
  const portrait = generateGrid({ widthCssPx: 800, heightCssPx: 1280 })
  const { configuration: next, unplaced } = withProfile(configuration, 'portrait', portrait)
  assert.equal(next.defaultOrientation, 'landscape')
  assert.deepEqual(next.pages[0].layouts.portrait.placements, [at('a', 0, 0), at('b', portrait.cols - 2, 0)])
  assert.deepEqual(next.pages[0].layouts.landscape, configuration.pages[0].layouts.landscape)
  assert.equal(unplaced, 1)
})

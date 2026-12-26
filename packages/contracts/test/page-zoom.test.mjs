import assert from 'node:assert/strict'
import test from 'node:test'
import { displayZooms, generateGrid, pageProfile, pageZoomAvailable, setPageZoom, v1PublicationIssues, withProfile } from '../src/index.ts'

// A page's own zoom (ADR-028, amended 2 December 2026): its grid comes from the display's screen at that zoom.

const at = (instanceId, col, row, cols = 2, rows = 2) => ({ instanceId, col, row, cols, rows })
const display = generateGrid({ widthCssPx: 800, heightCssPx: 480 }, 100)
const widget = id => ({ id, definitionId: '00000000-0000-4000-8000-000000000001', bindings: {}, settings: {} })
const configuration = (page = {}) => ({
  formatVersion: 1, defaultOrientation: 'landscape', profiles: { landscape: display }, pageOrder: ['p', 'q'], homePageId: 'p',
  pages: [
    { id: 'p', name: 'Home', background: null, widgets: [widget('00000000-0000-4000-8000-00000000000a'), widget('00000000-0000-4000-8000-00000000000b')],
      layouts: { landscape: { type: 'grid', placements: [at('00000000-0000-4000-8000-00000000000a', 0, 0), at('00000000-0000-4000-8000-00000000000b', 8, 4)] } }, ...page },
    { id: 'q', name: 'Other', background: null, widgets: [], layouts: { landscape: { type: 'grid', placements: [] } } },
  ],
})

test('a page without a zoom uses the display grid; one with a zoom gets the grid for it', () => {
  const plain = configuration()
  assert.equal(pageProfile(plain, plain.pages[0], 'landscape'), display)
  const zoomed = configuration({ zoom: 150 })
  assert.deepEqual(pageProfile(zoomed, zoomed.pages[0], 'landscape'), generateGrid(display, 150))
  assert.equal(pageProfile(zoomed, zoomed.pages[0], 'portrait'), undefined, 'no grid for an orientation the display lacks')
})

test('setting a page zoom moves its placements onto the new grid and leaves other pages alone', () => {
  const result = setPageZoom(configuration(), 'p', 200)
  const page = result.configuration.pages[0]
  assert.equal(page.zoom, 200)
  const grid = generateGrid(display, 200)
  assert.deepEqual([grid.cols, grid.rows], [5, 3])
  // 10 × 6 → 5 × 3: the widget at column 9 moves in from the edge, or is unplaced where no room is left.
  for (const placement of page.layouts.landscape.placements) assert.ok(placement.col + placement.cols <= 5 && placement.row + placement.rows <= 3)
  assert.equal(page.layouts.landscape.placements.length + (result.unplaced.landscape ?? 0), 2)
  assert.deepEqual(result.configuration.pages[1], configuration().pages[1])
  const back = setPageZoom(result.configuration, 'p', 100)
  assert.equal(back.configuration.pages[0].zoom, undefined, "the display's own zoom clears the page's")
})

test('publishing checks placements against the page grid and reports a zoom the screen has no grid for', () => {
  const zoomed = configuration({ zoom: 200 })
  const issues = v1PublicationIssues(zoomed).map(issue => issue.code + ' ' + issue.path)
  assert.ok(issues.includes('OUT_OF_BOUNDS /configuration/pages/0/layouts/landscape/placements/1'), 'column 9 is outside a 5 × 3 grid')
  const tiny = { ...configuration({ zoom: 75 }), profiles: { landscape: generateGrid({ widthCssPx: 2560, heightCssPx: 1440 }, 100) } }
  assert.equal(generateGrid(tiny.profiles.landscape, 75), null)
  assert.ok(v1PublicationIssues(tiny).some(issue => issue.code === 'PAGE_ZOOM_UNAVAILABLE' && issue.path === '/configuration/pages/0/zoom'))
})

test('recalibrating keeps a page zoom on the new screen, and drops one the screen has no grid for', () => {
  const zoomed = configuration({ zoom: 150 })
  const larger = generateGrid({ widthCssPx: 1280, heightCssPx: 800 }, 100)
  const next = withProfile(zoomed, 'landscape', larger).configuration
  assert.equal(next.pages[0].zoom, 150)
  assert.deepEqual(pageProfile(next, next.pages[0], 'landscape'), generateGrid(larger, 150))
  const small = generateGrid({ widthCssPx: 2560, heightCssPx: 1440 }, 100)
  const tiny = configuration({ zoom: 75 })
  assert.equal(withProfile(tiny, 'landscape', small).configuration.pages[0].zoom, undefined)
})

test('a Full Page is offered only the zooms that leave its widget room, and always 100% and under', () => {
  const zooms = (widthCssPx, heightCssPx, fullPage = true) => {
    const orientation = widthCssPx >= heightCssPx ? 'landscape' : 'portrait'
    return displayZooms.filter(zoom => pageZoomAvailable({ profiles: { [orientation]: generateGrid({ widthCssPx, heightCssPx }, 100) } }, zoom, fullPage))
  }
  assert.deepEqual(zooms(860, 480), [75, 100, 125], 'the 7″ Pi')
  assert.deepEqual(zooms(860, 480, false), [75, 100, 125, 150, 200], 'a grid page keeps them all')
  assert.deepEqual(zooms(1180, 820), [75, 100, 125, 150, 200])
  assert.deepEqual(zooms(820, 1180), [75, 100, 125, 150, 200], 'either way round')
  assert.deepEqual(zooms(1280, 720), [75, 100, 125, 150])
  assert.deepEqual(zooms(568, 320), [75, 100], 'a very small screen')
})

test('recalibrating drops a Full Page zoom the new screen has no room for', () => {
  const large = { ...configuration({ zoom: 200, fullPage: { instanceId: '00000000-0000-4000-8000-00000000000a' } }),
    profiles: { landscape: generateGrid({ widthCssPx: 1920, heightCssPx: 1080 }, 100) } }
  const zoomOn = (widthCssPx, heightCssPx) => withProfile(large, 'landscape', generateGrid({ widthCssPx, heightCssPx }, 100)).configuration.pages[0].zoom
  assert.equal(zoomOn(1180, 820), 200)
  assert.equal(zoomOn(860, 480), undefined)
})

import assert from 'node:assert/strict'
import test from 'node:test'
import { displayZooms, generateGrid, gridPitch } from '../src/index.ts'
import { layoutActions, placedGrants, standardRegistry, widgetGridScale, widgetTileGeometry } from '../src/widgets/index.ts'

test('tiles take the real grid at every display zoom that can hold the footprint', () => {
  const screen = { widthCssPx: 800, heightCssPx: 480 }
  const tiles = widgetTileGeometry(screen, 2, 2)
  assert.deepEqual(tiles.map(tile => tile.displayZoom), [...displayZooms])
  const reference = tiles.find(tile => tile.displayZoom === 100)
  // 800 × 480 at 100% is the reference grid: 10 × 6 cells, an 8 px gap, scale 1.
  assert.equal(reference.zoom, 100)
  assert.equal(reference.width, 2 * (800 - 24 + 8) / 10 - 8)
  assert.equal(reference.height, 2 * (480 - 24 + 8) / 6 - 8)
  for (const tile of tiles) {
    const grid = generateGrid(screen, tile.displayZoom)
    assert.equal(tile.pitch, gridPitch(grid))
    assert.equal(tile.zoom, widgetGridScale(grid))
  }
  // At 200% this screen's grid is 5 × 3 cells, too small for a 6 × 4 widget.
  assert.deepEqual(widgetTileGeometry(screen, 6, 4).map(tile => tile.displayZoom), [75, 100, 125, 150])
})

test('grants cover only the actions the placed footprints send, within the capability', () => {
  const toggle = { type: 'toggle', value: { ref: 'device.isOn' }, action: { input: 'device', name: 'setPower' }, arg: 'isOn', label: 'Power' }
  const range = { type: 'range', value: { ref: 'device.level' }, action: { input: 'device', name: 'setLevel' }, arg: 'level', label: 'Level', min: 0, max: 100, step: 1,
    tap: { action: { input: 'device', name: 'setPower' }, arg: 'isOn', value: { ref: 'device.isOn' } } }
  const manifest = {
    formatVersion: 1, key: 'test.light', release: '1.0.0', title: 'Light', settings: {},
    inputs: { device: { capability: 'light.power.v1' } },
    layouts: [{ footprint: '1x1', root: toggle }, { footprint: '2x2', root: { type: 'column', children: [range, { type: 'text', text: 'x' }] } }],
  }
  assert.deepEqual(layoutActions(manifest.layouts[1].root), [{ input: 'device', name: 'setLevel' }, { input: 'device', name: 'setPower' }])
  assert.deepEqual(placedGrants(manifest, ['1x1'], standardRegistry), { device: ['setPower'] })
  assert.deepEqual(placedGrants(manifest, ['1x1', '2x2'], standardRegistry), { device: ['setLevel', 'setPower'] })
  assert.deepEqual(placedGrants(manifest, [], standardRegistry), {})
  // A size inside a range layout gets that layout's actions (doc 36).
  const ranged = { ...manifest, layouts: [manifest.layouts[0], { ...manifest.layouts[1], footprint: '2x2..4x4' }] }
  assert.deepEqual(placedGrants(ranged, ['3x2'], standardRegistry), { device: ['setLevel', 'setPower'] })
  assert.deepEqual(placedGrants(ranged, ['5x5'], standardRegistry), {})
  // An action the capability doesn't declare is never granted.
  const forged = { ...manifest, layouts: [{ footprint: '1x1', root: { ...toggle, action: { input: 'device', name: 'unlock' } } }] }
  assert.deepEqual(placedGrants(forged, ['1x1'], standardRegistry), {})
})

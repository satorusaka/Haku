import assert from 'node:assert/strict'
import { test } from 'node:test'
import { generateGrid } from '@haku/contracts'
import { screenProfile } from '../src/screen-profile.ts'

const calibrated = (widthCssPx, heightCssPx, zoom) => generateGrid({ widthCssPx, heightCssPx }, zoom)
const drawn = (profile, width, height) => {
  const { widthCssPx, heightCssPx, zoom } = screenProfile(profile, { width, height })
  return [widthCssPx, heightCssPx, zoom]
}

test('a calibrated screen keeps the page’s own profile, whatever its zoom', () => {
  for (const zoom of [75, 100, 150, 200]) {
    const profile = calibrated(860, 480, zoom)
    assert.equal(screenProfile(profile, { width: 860, height: 480 }), profile)
  }
})

test('another screen is filled at the page’s zoom, larger, smaller or turned', () => {
  assert.deepEqual(drawn(calibrated(800, 480, 100), 1024, 600), [1024, 600, 100])
  assert.deepEqual(drawn(calibrated(1180, 820, 125), 1180, 746), [1180, 746, 125])
  assert.deepEqual(drawn(calibrated(1180, 820, 75), 480, 320), [480, 320, 75])
  assert.deepEqual(drawn(calibrated(1180, 820, 150), 820, 1180), [820, 1180, 150])
})

test('a zoom over 100% steps down where the widget would lack room', () => {
  assert.deepEqual(drawn(calibrated(1920, 1080, 200), 1180, 700), [1180, 700, 150])
  assert.deepEqual(drawn(calibrated(1920, 1080, 200), 800, 480), [800, 480, 125])
  assert.deepEqual(drawn(calibrated(1920, 1080, 200), 480, 320), [480, 320, 100])
})

test('a display zoom that never had that room is kept on a larger screen', () => {
  assert.deepEqual(drawn(calibrated(860, 480, 150), 870, 480), [870, 480, 150])
})

test('a screen no grid fits is still filled', () => {
  assert.deepEqual(drawn(calibrated(800, 480, 100), 120, 90), [120, 90, 100])
})

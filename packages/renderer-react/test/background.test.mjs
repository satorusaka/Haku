import assert from 'node:assert/strict'
import { test } from 'node:test'
import { coverSize, keyRamp, oklchToHex, paintedWidth, shaderAnimates, shaderColors, shaderFrame, stillFrame } from '../src/display/background.ts'
import { hexToOklch } from '../src/display/style.ts'

test('a display asks for its screen in device pixels, and in CSS pixels in Low power', () => {
  assert.deepEqual(coverSize({ width: 800, height: 480 }, 1, false), { width: 800, height: 480 })
  assert.deepEqual(coverSize({ width: 1366, height: 1024 }, 2, false), { width: 2732, height: 2048 })
  assert.deepEqual(coverSize({ width: 1024, height: 768 }, 0.5, false), { width: 1024, height: 768 })
  assert.deepEqual(coverSize({ width: 1366, height: 1024 }, 2, true), { width: 1366, height: 1024 })
  assert.deepEqual(coverSize({ width: 1180.5, height: 820 }, 2, false), { width: 2361, height: 1640 })
})

test('OKLCH converts back to the hex it came from', () => {
  for (const hex of ['#54d8f4', '#1a1b1e', '#f4f4f2', '#c0283f']) {
    assert.equal(oklchToHex(hexToOklch(hex)), hex)
  }
})

test('shaders default to a ramp of the key colour, dark on dark displays and light on light ones', () => {
  const dark = keyRamp('#54d8f4', 'dark')
  const light = keyRamp('#54d8f4', 'light')
  assert.equal(dark.length, 4)
  assert.ok(dark.every(color => /^#[0-9a-f]{6}$/.test(color)))
  assert.ok(hexToOklch(dark[0]).l < 0.3 && hexToOklch(light[0]).l > 0.9)
  const background = { type: 'shader', preset: 'meshGradient', colors: null, speed: 1 }
  assert.deepEqual(shaderColors(background, '#54d8f4', 'dark'), dark)
  assert.deepEqual(shaderColors({ ...background, colors: ['#000000', '#ffffff'] }, '#54d8f4', 'dark'), ['#000000', '#ffffff'])
})

test('shaders hold a still frame in Low power, with reduced motion and at speed 0', () => {
  const background = { type: 'shader', preset: 'meshGradient', colors: null, speed: 1 }
  assert.equal(shaderAnimates(background, false, false), true)
  assert.equal(shaderAnimates(background, true, false), false)
  assert.equal(shaderAnimates(background, false, true), false)
  assert.equal(shaderAnimates({ ...background, speed: 0 }, false, false), false)
  assert.equal(shaderAnimates({ ...background, preset: 'warp' }, false, false), true)
  assert.equal(shaderFrame(background, 5000, false), stillFrame)
})

test('animated shaders advance in 30 fps steps at the background speed', () => {
  const background = { type: 'shader', preset: 'meshGradient', colors: null, speed: 0.5 }
  assert.equal(shaderFrame(background, 0, true), stillFrame)
  assert.equal(shaderFrame(background, 1000, true), stillFrame + 500)
  // Between two 30 fps steps the frame doesn't move.
  assert.equal(shaderFrame(background, 1010, true), shaderFrame(background, 1000, true))
})

test('a bare tile takes white text on a shader or image, shaded where it is light, and dark text on a light colour', async () => {
  const { backdropTone } = await import('../src/display/background.ts')
  const image = dim => ({ type: 'image', imageId: '00000000-0000-4000-8000-000000000000', fit: 'fill', focus: { x: 0.5, y: 0.5 }, dim })
  assert.equal(backdropTone(null, 'dark', '#54d8f4'), 'dark')
  assert.equal(backdropTone(undefined, 'light', '#54d8f4'), 'light')
  assert.equal(backdropTone({ type: 'solid', color: '#f4f4f2' }, 'dark', '#54d8f4'), 'light')
  assert.equal(backdropTone({ type: 'solid', color: '#1a1b1e' }, 'light', '#54d8f4'), 'dark')
  assert.equal(backdropTone({ type: 'shader', preset: 'meshGradient', colors: null, speed: 1 }, 'dark', '#54d8f4'), 'dark')
  assert.equal(backdropTone({ type: 'shader', preset: 'meshGradient', colors: null, speed: 1 }, 'light', '#54d8f4'), 'shaded')
  assert.equal(backdropTone({ type: 'shader', preset: 'warp', colors: ['#ffffff', '#eeeeee'], speed: 1 }, 'dark', '#54d8f4'), 'shaded')
  // A bright photo is shaded with no dim and dark under a 60% dim; one not yet read follows the dim, then the appearance.
  assert.equal(backdropTone(image(0), 'dark', '#54d8f4', '#d8d4c8'), 'shaded')
  assert.equal(backdropTone(image(60), 'light', '#54d8f4', '#d8d4c8'), 'dark')
  assert.equal(backdropTone(image(60), 'light', '#54d8f4'), 'dark')
  assert.equal(backdropTone(image(0), 'light', '#54d8f4'), 'shaded')
})

test('the dots of a CMYK print are as far apart on any screen, and never finer than its pixels can draw', async () => {
  const { printSize } = await import('../src/display/background.ts')
  const apart = (size, height) => height / (400 + (7 - 400) * size ** 0.7)
  const photo = { width: 1500, height: 1000 }
  assert.equal(Math.round(apart(printSize(5, { width: 1200, height: 700 }, photo, 2), 800) * 100), 500)
  assert.equal(Math.round(apart(printSize(5, { width: 600, height: 300 }, photo, 2), 400) * 100), 500)
  // Low power on a large screen draws fewer pixels than the screen has.
  assert.equal(Math.round(apart(printSize(3, { width: 1920, height: 1080 }, photo, 0.5), 1280) * 100), 1100)
  // The shader takes a size from 0 to 1.
  for (const [dot, height] of [[1, 4000], [500, 400]]) {
    const size = printSize(dot, { width: height * 1.5, height }, photo, 100)
    assert.ok(size >= 0 && size <= 1)
  }
})

test('text on a filtered image is chosen for the colours the filter leaves', async () => {
  const { backdropTone } = await import('../src/display/background.ts')
  const image = (preset, colors, amount = 50, dim = 0) =>
    ({ type: 'image', imageId: '00000000-0000-4000-8000-000000000000', fit: 'fill', focus: { x: 0.5, y: 0.5 }, dim, blur: 0, filter: { preset, amount, colors } })
  const pale = '#d8d4c8', night = '#202428', middling = '#8a9094'
  // Paper, glass and dither keep the image's average; large halftone dots show their dark ground.
  for (const preset of ['paper', 'glass', 'dither', 'cmyk']) assert.equal(backdropTone(image(preset, 'image'), 'dark', '#54d8f4', middling), 'shaded')
  assert.equal(backdropTone(image('halftone', 'image', 100), 'dark', '#54d8f4', middling), 'dark')
  assert.equal(backdropTone(image('halftone', 'image', 100), 'dark', '#54d8f4', pale), 'shaded')
  // In the key colour a pale photo is dark on a dark display, and a night photo light on a light one, read or not.
  for (const preset of ['halftone', 'dither']) for (const sampled of [pale, night, undefined]) {
    assert.equal(backdropTone(image(preset, 'key'), 'dark', '#54d8f4', sampled), 'dark')
    assert.equal(backdropTone(image(preset, 'key'), 'light', '#54d8f4', sampled), 'shaded')
  }
  assert.equal(backdropTone(image('dither', 'key', 50, 80), 'light', '#54d8f4', pale), 'dark')
  // Until the image is read, its own colours follow the dim and the appearance as without a filter.
  assert.equal(backdropTone(image('paper', 'image'), 'light', '#54d8f4'), 'shaded')
  // Photos the same.
  const photos = { type: 'photos', dim: 0, blur: 0, filter: { preset: 'halftone', amount: 100, colors: 'image' } }
  assert.equal(backdropTone(photos, 'dark', '#54d8f4', middling), 'dark')
  assert.equal(backdropTone({ ...photos, filter: undefined }, 'dark', '#54d8f4', middling), 'shaded')
})

test('a page shows text on its background with a Full Page or a placed bare widget', async () => {
  const { showsTextOnBackground } = await import('../src/widgets/model.ts')
  const manifest = { settings: { background: { kind: 'background', label: 'Background', default: true } } }
  const page = (background, more) => ({ widgets: [{ id: 'a', definitionId: 'clock', settings: { background } }], ...more })
  const placed = [{ instanceId: 'a' }]
  assert.equal(showsTextOnBackground(page(true), placed, () => manifest), false)
  assert.equal(showsTextOnBackground(page(false), placed, () => manifest), true)
  assert.equal(showsTextOnBackground(page(false), [], () => manifest), false, 'an unplaced widget is not on the page')
  assert.equal(showsTextOnBackground(page(false), placed, () => undefined), false)
  assert.equal(showsTextOnBackground(page(true, { fullPage: { instanceId: 'a' } }), undefined, () => manifest), true)
})

test('an image is drawn as wide as it fills or fits its box', () => {
  // A 3:2 image on a 16:9 screen: filling crops its top and bottom, fitting leaves bars at the sides.
  assert.equal(paintedWidth({ width: 1600, height: 900 }, { width: 3000, height: 2000 }, 'fill'), 1600)
  assert.equal(paintedWidth({ width: 1600, height: 900 }, { width: 3000, height: 2000 }, 'fit'), 1350)
  // A portrait image filling a landscape screen is drawn at the screen's width.
  assert.equal(paintedWidth({ width: 1600, height: 900 }, { width: 1000, height: 2000 }, 'fill'), 1600)
  assert.equal(paintedWidth({ width: 1600, height: 900 }, { width: 1000, height: 2000 }, 'fit'), 450)
})

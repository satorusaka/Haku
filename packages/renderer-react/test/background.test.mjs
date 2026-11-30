import assert from 'node:assert/strict'
import { test } from 'node:test'
import { keyRamp, oklchToHex, renditionWidth, shaderAnimates, shaderColors, shaderFrame, stillFrame } from '../src/v2/background.ts'
import { hexToOklch } from '../src/v2/style.ts'

test('a display loads the smallest rendition that covers its screen, and 640 in Low power', () => {
  assert.equal(renditionWidth(800, 1, false), 1280)
  assert.equal(renditionWidth(1280, 1, false), 1280)
  assert.equal(renditionWidth(1024, 2, false), 2560)
  assert.equal(renditionWidth(1920, 2, false), 2560)
  assert.equal(renditionWidth(600, 1, false), 640)
  assert.equal(renditionWidth(1920, 2, true), 640)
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

test('shaders hold a still frame in Low power, with reduced motion, at speed 0 and for Waves', () => {
  const background = { type: 'shader', preset: 'meshGradient', colors: null, speed: 1 }
  assert.equal(shaderAnimates(background, false, false), true)
  assert.equal(shaderAnimates(background, true, false), false)
  assert.equal(shaderAnimates(background, false, true), false)
  assert.equal(shaderAnimates({ ...background, speed: 0 }, false, false), false)
  assert.equal(shaderAnimates({ ...background, preset: 'waves' }, false, false), false)
  assert.equal(shaderFrame(background, 5000, false), stillFrame)
})

test('animated shaders advance in 30 fps steps at the background speed', () => {
  const background = { type: 'shader', preset: 'meshGradient', colors: null, speed: 0.5 }
  assert.equal(shaderFrame(background, 0, true), stillFrame)
  assert.equal(shaderFrame(background, 1000, true), stillFrame + 500)
  // Between two 30 fps steps the frame doesn't move.
  assert.equal(shaderFrame(background, 1010, true), shaderFrame(background, 1000, true))
})

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { artworkPalette, tuneForWhite } from '../src/display/image-color.ts'

const lightness = hex => {
  const n = parseInt(hex.slice(1), 16), [r, g, b] = [n >> 16 & 255, n >> 8 & 255, n & 255].map(v => v / 255)
  return (Math.max(r, g, b) + Math.min(r, g, b)) / 2
}

// Doc 35 (HAK-382): four shader colours from artwork, tuned so white text reads on them.
test('an artwork palette has four colours, most prominent hue first, each dark enough for white text', () => {
  const pixels = []
  for (let i = 0; i < 60; i++) pixels.push(255, 200, 80, 255) // a bright yellow, mostly
  for (let i = 0; i < 20; i++) pixels.push(40, 90, 200, 255) // some blue
  for (let i = 0; i < 20; i++) pixels.push(255, 255, 255, 255) // white doesn't count
  const colors = artworkPalette(pixels)
  assert.equal(colors.length, 4)
  for (const color of colors) assert.ok(lightness(color) >= 0.215 && lightness(color) <= 0.425, color)
  const [first] = colors, n = parseInt(first.slice(1), 16)
  assert.ok((n >> 16 & 255) > (n & 255), 'yellow leads')
  assert.deepEqual(artworkPalette([]).length, 4)
  for (const color of tuneForWhite(['#ffffff', '#000000', '#54d8f4'])) assert.ok(lightness(color) <= 0.425 && lightness(color) >= 0.215)
})

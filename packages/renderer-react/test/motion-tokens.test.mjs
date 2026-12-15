import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { easeInOutCurve, glideDuration } from '../src/v3/glide-math.ts'

// Motion timing lives in the host tokens in style.css. Motion computed in JavaScript copies them; this keeps the copies
// honest, so retuning a token can't leave glides moving differently from the values and charts beside them.
const css = readFileSync(new URL('../src/v3/style.css', import.meta.url), 'utf8')
const root = css.slice(0, css.indexOf('}', css.indexOf('--hv3-dur-move')))
const token = name => {
  const found = root.match(new RegExp(`${name}:\\s*([^;]+);`))
  assert.ok(found, `${name} is defined in style.css`)
  return found[1].trim()
}
const ms = value => { const found = value.match(/^([\d.]+)ms$/); assert.ok(found, `${value} is in ms`); return Number(found[1]) }
const bezier = value => { const found = value.match(/^cubic-bezier\(([^)]+)\)$/); assert.ok(found, `${value} is a cubic-bezier`); return found[1].split(',').map(Number) }

test('glides last --hv3-dur-move', () => {
  assert.equal(glideDuration, ms(token('--hv3-dur-move')), 'update glideDuration in glide-math.ts to match the token')
})

test('glides ease with --hv3-ease-in-out', () => {
  assert.deepEqual([...easeInOutCurve], bezier(token('--hv3-ease-in-out')), 'update easeInOutCurve in glide-math.ts to match the token')
})

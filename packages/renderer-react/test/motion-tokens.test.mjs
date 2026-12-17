import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { easeInOutCurve, moveDuration, revealDuration, travelDuration } from '../src/v3/motion-tokens.ts'
import { glideDuration } from '../src/v3/glide-math.ts'

// Motion timing lives in the host tokens in style.css. Motion computed in JavaScript copies them in motion-tokens.ts;
// this keeps the copies honest, so retuning a token can't leave glides or chart cleanup out of step with the CSS.
const css = readFileSync(new URL('../src/v3/style.css', import.meta.url), 'utf8')
// The first definition of each token is its full-motion value; low power sets them to 0 later in the file.
const token = name => {
  const found = css.match(new RegExp(`${name}:\\s*([^;]+);`))
  assert.ok(found, `${name} is defined in style.css`)
  return found[1].trim()
}
const ms = value => { const found = value.match(/^([\d.]+)ms$/); assert.ok(found, `${value} is in ms`); return Number(found[1]) }
const bezier = value => { const found = value.match(/^cubic-bezier\(([^)]+)\)$/); assert.ok(found, `${value} is a cubic-bezier`); return found[1].split(',').map(Number) }

test('the move duration matches --hv3-dur-move, and glides use it', () => {
  assert.equal(moveDuration, ms(token('--hv3-dur-move')), 'update moveDuration in motion-tokens.ts to match the token')
  assert.equal(glideDuration, moveDuration)
})

test('the reveal duration matches --hv3-dur-reveal', () => {
  assert.equal(revealDuration, ms(token('--hv3-dur-reveal')), 'update revealDuration in motion-tokens.ts to match the token')
})

test('the ease-in-out curve matches --hv3-ease-in-out', () => {
  assert.deepEqual([...easeInOutCurve], bezier(token('--hv3-ease-in-out')), 'update easeInOutCurve in motion-tokens.ts to match the token')
})

test('the travel duration matches --hv3-dur-travel (HAK-350)', () => {
  assert.equal(travelDuration, ms(token('--hv3-dur-travel')), 'update travelDuration in motion-tokens.ts to match the token')
})

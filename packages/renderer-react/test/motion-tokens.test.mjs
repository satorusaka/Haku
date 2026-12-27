import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { baseDuration, easeInOutCurve, easeOutCurve, moveDuration, quickDuration, revealDuration, travelDuration, turnDuration, glyphDuration, resizeDuration } from '../src/widgets/motion-tokens.ts'
import { glideDuration } from '../src/widgets/glide-math.ts'

// Motion timing lives in the host tokens in style.css. Motion computed in JavaScript copies them in motion-tokens.ts;
// this keeps the copies honest, so retuning a token can't leave glides or chart cleanup out of step with the CSS.
const css = readFileSync(new URL('../src/widgets/style.css', import.meta.url), 'utf8')
// The first definition of each token is its full-motion value; low power sets them to 0 later in the file.
const token = name => {
  const found = css.match(new RegExp(`${name}:\\s*([^;]+);`))
  assert.ok(found, `${name} is defined in style.css`)
  return found[1].trim()
}
const ms = value => { const found = value.match(/^([\d.]+)ms$/); assert.ok(found, `${value} is in ms`); return Number(found[1]) }
const bezier = value => { const found = value.match(/^cubic-bezier\(([^)]+)\)$/); assert.ok(found, `${value} is a cubic-bezier`); return found[1].split(',').map(Number) }

test('the move duration matches --hw-dur-move, and glides use it', () => {
  assert.equal(moveDuration, ms(token('--hw-dur-move')), 'update moveDuration in motion-tokens.ts to match the token')
  assert.equal(glideDuration, moveDuration)
})

test('the reveal duration matches --hw-dur-reveal', () => {
  assert.equal(revealDuration, ms(token('--hw-dur-reveal')), 'update revealDuration in motion-tokens.ts to match the token')
})

test('the ease-in-out curve matches --hw-ease-in-out', () => {
  assert.deepEqual([...easeInOutCurve], bezier(token('--hw-ease-in-out')), 'update easeInOutCurve in motion-tokens.ts to match the token')
})

test('the ease-out curve matches --hw-ease-out (HAK-674)', () => {
  assert.deepEqual([...easeOutCurve], bezier(token('--hw-ease-out')), 'update easeOutCurve in motion-tokens.ts to match the token')
})

test('the travel duration matches --hw-dur-travel (HAK-350)', () => {
  assert.equal(travelDuration, ms(token('--hw-dur-travel')), 'update travelDuration in motion-tokens.ts to match the token')
})

test('the page turn duration matches --hw-dur-turn (HAK-674)', () => {
  assert.equal(turnDuration, ms(token('--hw-dur-turn')), 'update turnDuration in motion-tokens.ts to match the token')
})

test('the roll durations match --hw-dur-base and --hw-dur-quick (HAK-702)', () => {
  assert.equal(baseDuration, ms(token('--hw-dur-base')), 'update baseDuration in motion-tokens.ts to match the token')
  assert.equal(quickDuration, ms(token('--hw-dur-quick')), 'update quickDuration in motion-tokens.ts to match the token')
})

test('the glyph spring duration matches --hw-dur-glyph (HAK-752)', () => {
  assert.equal(glyphDuration, ms(token('--hw-dur-glyph')), 'update glyphDuration in motion-tokens.ts to match the token')
})

test('the resize duration matches --hw-dur-resize', () => {
  assert.equal(resizeDuration, ms(token('--hw-dur-resize')), 'update resizeDuration in motion-tokens.ts to match the token')
})

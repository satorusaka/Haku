import test from 'node:test'
import assert from 'node:assert/strict'
import { glideDuration, glideEnd, glideSpeed, glideTarget, glideValue, retarget } from '../src/widgets/glide-math.ts'

test('a glide from rest eases between the values and lands', () => {
  const glide = retarget(undefined, 10, 90, 90, 0)
  assert.equal(glide.speed, undefined)
  assert.equal(glideValue(glide, 0), 10)
  assert.equal(glideValue(glide, glideDuration), 90)
  assert.ok(glideSpeed(glide, 0) < 0.01, 'starts from rest')
})

test('a new target mid-glide keeps the position and speed, then brakes into it without overshooting', () => {
  // Heading from 90 down to 20, retargeted to 60 at 120 ms: 60 is still ahead but close, so the glide is shortened.
  const first = retarget(undefined, 90, 20, 20, 0)
  const at = 120, current = glideValue(first, at), speed = glideSpeed(first, at)
  assert.ok(speed < -0.5 && current > 60, `moving fast at 120 ms: ${speed} at ${current}`)
  const next = retarget(first, current, 60, 60, at)
  assert.ok(Math.abs(glideValue(next, at) - current) < 1e-9, 'starts where the mark is')
  assert.ok(Math.abs(glideSpeed(next, at + 0.5) - speed) / -speed < 0.05, `carries the speed: ${glideSpeed(next, at + 0.5)} vs ${speed}`)
  assert.ok(glideEnd(next) < at + glideDuration, `shortened to ${glideEnd(next) - at} ms`)
  assert.equal(glideValue(next, glideEnd(next)), 60)
  assert.equal(glideSpeed(next, glideEnd(next)), 0)
  let last = current
  for (let t = at; t <= glideEnd(next); t += 1) { const v = glideValue(next, t); assert.ok(v <= last + 1e-9 && v >= 60 - 1e-9, `no overshoot: ${v}`); last = v }
})

test('a target far enough ahead keeps the full move duration', () => {
  const first = retarget(undefined, 0, 50, 50, 0)
  const at = 60, current = glideValue(first, at)
  const next = retarget(first, current, 200, 200, at)
  assert.equal(glideEnd(next), at + glideDuration)
  assert.ok(Math.abs(glideSpeed(next, at + 0.25) - glideSpeed(first, at)) < 0.02)
  assert.equal(glideValue(next, glideEnd(next)), 200)
})

test('a target behind the mark turns it around within about 5% of the distance', () => {
  const first = retarget(undefined, 0, 100, 100, 0)
  const at = 140, current = glideValue(first, at)
  const next = retarget(first, current, 10, 10, at)
  let peak = current
  assert.equal(glideEnd(next), at + glideDuration)
  for (let t = at; t <= at + glideDuration; t += 2) peak = Math.max(peak, glideValue(next, t))
  assert.ok(peak > current && peak - current <= 0.06 * (current - 10), `runs on ${peak - current} before turning`)
  assert.equal(glideValue(next, at + glideDuration), 10)
})

test('a target in the direction of travel continues without slowing to a stop first', () => {
  const first = retarget(undefined, 0, 50, 50, 0)
  const at = 140, current = glideValue(first, at)
  const next = retarget(first, current, 100, 100, at)
  let last = current
  for (let t = at + 4; t <= at + glideDuration; t += 4) { const v = glideValue(next, t); assert.ok(v >= last - 1e-9, 'monotone'); last = v }
  assert.equal(last, 100)
})

test('a landed glide passes no speed on', () => {
  const first = retarget(undefined, 0, 50, 50, 0)
  assert.equal(retarget(first, 50, 80, 80, glideDuration + 10).speed, undefined)
})

test('clock angles take the short way round', () => {
  assert.equal(glideTarget('$clock.minuteAngle', 354, 0), 360)
  assert.equal(glideTarget('$settings.n', 354, 0), 0)
})

test('a glide can take its own duration and keeps it when retargeted from rest or reversed (HAK-350)', () => {
  const travel = retarget(undefined, 20, 35, 35, 0, 1000)
  assert.equal(glideEnd(travel), 1000)
  assert.ok(glideValue(travel, 500) > 20 && glideValue(travel, 500) < 35)
  // The next report lands mid-glide: the blind keeps moving at its speed rather than stopping at 35 first.
  const next = retarget(travel, glideValue(travel, 900), 50, 50, 900, 1000)
  assert.ok(next.speed > 0)
  assert.ok(glideValue(next, 950) > glideValue(travel, 900))
  assert.equal(retarget(undefined, 0, 10, 10, 0).duration, undefined)
})

test('a gliding read-out counts in the precision of the value it is heading to', async () => {
  const { readout } = await import('../src/widgets/glide-math.ts')
  assert.equal(readout(50.568, 50), 51)
  assert.equal(readout(40.44, 60), 40)
  assert.equal(readout(20.47, 22.5), 20.5)
  assert.equal(readout(true, 1), true)
  assert.equal(readout(3.3, null), 3.3)
})

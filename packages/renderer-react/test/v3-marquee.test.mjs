import test from 'node:test'
import assert from 'node:assert/strict'
import { marqueeCycle, marqueeKeyframes, marqueeOverflows, marqueePause, marqueeTravelTime } from '../src/v3/marquee-math.ts'

test('a trip takes its text and gap at 30 units a second', () => {
  assert.equal(marqueeTravelTime(300, 1), 10)
  assert.equal(marqueeTravelTime(300, 2), 5)
})

test('the tile cycle is the pause and the longest trip, and nothing while every line is still', () => {
  assert.equal(marqueeCycle([]), 0)
  assert.equal(marqueeCycle([4, 9, 6]), marqueePause + 9)
})

test('a line pauses at its start, scrolls its trip and ends where it began, in step with the cycle', () => {
  const { motion, lead } = marqueeKeyframes(300, 10, 12, 12)
  assert.deepEqual(motion.map(frame => [frame.offset, frame.transform]), [[0, 'translateX(0px)'], [2 / 12, 'translateX(0px)'], [1, 'translateX(-300px)']])
  // The leading fade is off during the pause and back off as the start returns.
  assert.equal(lead[0]['--hv3-marquee-lead'], '0px')
  assert.equal(lead[1]['--hv3-marquee-lead'], '0px')
  assert.equal(lead[2]['--hv3-marquee-lead'], '12px')
  assert.equal(lead.at(-1)['--hv3-marquee-lead'], '0px')
  for (const frames of [motion, lead]) for (let i = 1; i < frames.length; i++) assert.ok(frames[i].offset >= frames[i - 1].offset)
})

test('a shorter line finishes its trip and waits at its start for the longest', () => {
  const { motion, lead } = marqueeKeyframes(120, 4, 12, 12)
  assert.deepEqual(motion.map(frame => [frame.offset, frame.transform]),
    [[0, 'translateX(0px)'], [2 / 12, 'translateX(0px)'], [6 / 12, 'translateX(-120px)'], [1, 'translateX(-120px)']])
  assert.equal(lead.find(frame => frame.offset === 6 / 12)['--hv3-marquee-lead'], '0px')
})

test('right-to-left lines scroll the other way', () => {
  assert.equal(marqueeKeyframes(80, 3, 5, 12, true).motion.at(-1).transform, 'translateX(80px)')
})

test('a line overflows only by more than half a pixel, so a box sized to its own text stays still', () => {
  assert.equal(marqueeOverflows(90.4, 90), false)
  assert.equal(marqueeOverflows(90, 90), false)
  assert.equal(marqueeOverflows(91, 90), true)
  assert.equal(marqueeOverflows(272, 139), true)
})

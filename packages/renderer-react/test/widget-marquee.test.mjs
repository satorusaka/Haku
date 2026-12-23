import test from 'node:test'
import assert from 'node:assert/strict'
import { listPause, listSpeed, marqueeCycle, marqueeKeyframes, marqueeOverflows, marqueePause, marqueeTravelTime } from '../src/widgets/marquee-math.ts'

test('a trip takes its text and gap at 30 units a second', () => {
  assert.equal(marqueeTravelTime(300, 1), 10)
  assert.equal(marqueeTravelTime(300, 2), 5)
})

test('the tile cycle is the pause and the longest trip, and nothing while every line is still', () => {
  assert.deepEqual(marqueeCycle([]), { cycle: 0, pause: 0 })
  const line = time => ({ time, pause: marqueePause })
  assert.deepEqual(marqueeCycle([line(4), line(9), line(6)]), { cycle: marqueePause + 9, pause: marqueePause })
})

test('a line pauses at its start, scrolls its trip and ends where it began, in step with the cycle', () => {
  const { motion, lead } = marqueeKeyframes(300, 10, 12, 12)
  assert.deepEqual(motion.map(frame => [frame.offset, frame.transform]), [[0, 'translateX(0px)'], [2 / 12, 'translateX(0px)'], [1, 'translateX(-300px)']])
  // The leading fade is off during the pause and back off as the start returns.
  assert.equal(lead[0].lead, 0)
  assert.equal(lead[1].lead, 0)
  assert.equal(lead[2].lead, 12)
  assert.equal(lead.at(-1).lead, 0)
  for (const frames of [motion, lead]) for (let i = 1; i < frames.length; i++) assert.ok(frames[i].offset >= frames[i - 1].offset)
})

test('a shorter line finishes its trip and waits at its start for the longest', () => {
  const { motion, lead } = marqueeKeyframes(120, 4, 12, 12)
  assert.deepEqual(motion.map(frame => [frame.offset, frame.transform]),
    [[0, 'translateX(0px)'], [2 / 12, 'translateX(0px)'], [6 / 12, 'translateX(-120px)'], [1, 'translateX(-120px)']])
  assert.equal(lead.find(frame => frame.offset === 6 / 12).lead, 0)
})

test('right-to-left lines scroll the other way', () => {
  assert.equal(marqueeKeyframes(80, 3, 5, 12, { rtl: true }).motion.at(-1).transform, 'translateX(80px)')
})

test('a line overflows only by more than half a pixel, so a box sized to its own text stays still', () => {
  assert.equal(marqueeOverflows(90.4, 90), false)
  assert.equal(marqueeOverflows(90, 90), false)
  assert.equal(marqueeOverflows(91, 90), true)
  assert.equal(marqueeOverflows(272, 139), true)
})

test("a scrolling list runs at 15 units a second and its longer pause holds the tile's marquee lines with it", () => {
  assert.equal(marqueeTravelTime(300, 1, listSpeed), 20)
  assert.deepEqual(marqueeCycle([{ time: 5, pause: marqueePause }, { time: 20, pause: listPause }]), { cycle: listPause + 20, pause: listPause })
  // A marquee line in that cycle waits out the list's pause before it moves.
  assert.equal(marqueeKeyframes(150, 5, 23, 12, { pause: listPause }).motion[1].offset, listPause / 23)
})

test('a list scrolls up, its rows ending where they began', () => {
  const { motion } = marqueeKeyframes(400, 20, 23, 12, { axis: 'y', pause: listPause })
  assert.deepEqual(motion.map(frame => frame.transform), ['translateY(0px)', 'translateY(0px)', 'translateY(-400px)'])
})

test('the leading fade shrinks with the distance left, so it never covers the returning start', () => {
  // 400 px in 20 s: 20 px a second. A 12 px fade starts to go 12 px (0.6 s) before the start is back.
  const cycle = 23, { motion, lead } = marqueeKeyframes(400, 20, cycle, 12, { axis: 'y', pause: 3 })
  const end = motion.at(-1).offset
  const out = lead.at(-2)
  assert.equal(out.lead, 12)
  assert.ok(Math.abs((end - out.offset) * cycle - 0.6) < 1e-9)
  // Halfway through that stretch the rows have 6 px to go and the fade is 6 px wide.
  const position = t => 400 * (t - 3) / 20, fadeAt = t => 12 * ((end * cycle) - t) / ((end - out.offset) * cycle)
  const t = end * cycle - 0.3
  assert.ok(Math.abs((400 - position(t)) - fadeAt(t)) < 1e-9)
})

test('only transforms animate: the fade slides in on its own element and the text lands where the motion puts it', () => {
  const px = frame => Number(/(-?[\d.]+)px/.exec(frame.transform)[1])
  for (const options of [{}, { rtl: true }, { axis: 'y', pause: listPause }]) {
    const { motion, edge, track, lead } = marqueeKeyframes(300, 10, 14, 12, options)
    for (const frames of [edge, track]) for (const frame of frames) assert.deepEqual(Object.keys(frame).sort(), ['offset', 'transform'])
    // The edge moves the fade in by exactly the lead, against the direction of travel.
    const sign = options.rtl ? 1 : -1
    lead.forEach((frame, i) => assert.equal(px(edge[i]), frame.lead === 0 ? 0 : -sign * frame.lead))
    // On screen the text is at the edge's move plus the track's, which is the motion at every keyframe of either.
    const value = (frames, offset) => {
      for (let i = 1; i < frames.length; i++) if (offset <= frames[i].offset) {
        const a = frames[i - 1], b = frames[i]
        return b.offset === a.offset ? px(b) : px(a) + (px(b) - px(a)) * (offset - a.offset) / (b.offset - a.offset)
      }
      return px(frames.at(-1))
    }
    for (const { offset } of track) assert.ok(Math.abs(value(edge, offset) + value(track, offset) - value(motion, offset)) < 1e-2)
  }
})

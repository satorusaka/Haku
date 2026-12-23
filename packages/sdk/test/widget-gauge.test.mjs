// Gauges (HAK-486): built from general scene parts, with the track always the whole arc or row.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { validateManifest } from '@haku/contracts/widgets'
import { gauge, input, widget } from 'haku-sdk/widgets'

const level = input('level', 'sensor.number.v1')
const value = level.field('value')

test('arc gauges draw the whole arc as the track and the value over it from the same start', () => {
  for (const [style, start, sweep] of [['ring', -90, 360], ['arc', 135, 270], ['half', 180, 180]]) {
    const drawn = gauge(value, { in: [0, 150], style })
    const [track, fill] = drawn.marks
    assert.deepEqual([track.type, track.start, track.sweep, track.paint, track.cap], ['arc', start, sweep, 'track', 'round'], style)
    assert.deepEqual([fill.start, fill.sweep, fill.paint, fill.transition], [start, { op: 'mapClamp', args: [value, 0, 150, 0, sweep] }, 'accent', 'move'], style)
    assert.equal(track.radius, fill.radius)
  }
  assert.deepEqual(gauge(value, { in: [0, 1], style: 'half' }).size, [100, 54], 'a half gauge ends under its stroke')
  const labelled = gauge(value, { in: [0, 100], style: 'half', labels: ['0', '100'], center: { digits: 0 } })
  assert.deepEqual(labelled.marks.slice(2).map(mark => [mark.text, mark.anchor]), [['0', 'start'], ['100', 'end'], [value, 'middle']])
  assert.throws(() => gauge(value, { in: [5, 5] }), RangeError)
})

test('a tick meter repeats its ticks across the width: a full track row, then the lit ticks up to the value', () => {
  const meter = gauge(value, { in: [0, 100], style: 'ticks', count: 48, paint: 'level' })
  assert.equal(meter.size, 'fill')
  const [track, lit] = meter.marks
  assert.deepEqual([track.type, track.count, track.body.fill], ['repeat', 48, 'track'])
  assert.deepEqual([lit.count, lit.body.type, lit.body.children[0].fill], [48, 'group', 'level'])
  assert.deepEqual(lit.body.opacity.args[0], { op: 'lt', args: [{ op: 'add', args: [{ ref: '$index' }, 0.5] }, { op: 'mapClamp', args: [value, 0, 100, 0, 48] }] })
  assert.throws(() => gauge(value, { in: [0, 1], style: 'ticks', count: 200 }), RangeError)
})

test('every style validates as an ordinary scene', () => {
  const manifest = widget('demo.gauges', '1.0.0', 'Gauges', [level], {
    '1x1': gauge(value, { in: [0, 100] }), '2x2': gauge(value, { in: [0, 100], style: 'arc', center: {} }),
    '4x2': gauge(value, { in: [0, 100], style: 'half', labels: ['0', '100'] }), '4x1': gauge(value, { in: [0, 100], style: 'ticks', count: 48 }),
  })
  assert.deepEqual(validateManifest(manifest), [])
})

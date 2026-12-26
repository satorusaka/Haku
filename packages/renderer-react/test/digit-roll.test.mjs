import assert from 'node:assert/strict'
import test from 'node:test'
import { columnAt, restColumns, rollFrames, rolling, rollTo } from '../src/widgets/digit-roll.ts'

const text = columns => columns.map(column => column.strip.get(column.to)).reverse().join('')
const strip = column => [...column.strip].sort((a, b) => a[0] - b[0]).map(([, char]) => char).join('')

test('only the characters that changed roll, up when the number rises and down when it falls (HAK-702)', () => {
  const up = rollTo(restColumns('23.0°'), '23.5°', true, 1)
  assert.deepEqual(up.map(rolling), [false, true, false, false, false])
  assert.deepEqual([up[1].at, up[1].to, strip(up[1])], [0, 1, '05'])
  const down = rollTo(restColumns('23.5°'), '23.0°', false, 1)
  assert.deepEqual([down[1].at, down[1].to], [0, -1])
})

test('a change mid-roll carries on past the characters between', () => {
  let columns = rollTo(restColumns('23.0'), '23.5', true, 1)
  columns = rollTo(columns, '24.0', true, 0.4)
  assert.deepEqual([columns[0].at, columns[0].to, strip(columns[0])], [0.4, 2, '050'])
  assert.deepEqual([columns[2].at, columns[2].to, strip(columns[2])], [0, 1, '34'])
  assert.equal(text(columns), '24.0')
  // The last position is always inside the strip, however many changes land.
  for (let i = 0; i < 40; i++) {
    columns = rollTo(columns, (24.5 + i / 2).toFixed(1), true, 0.3)
    for (const column of columns) assert.ok(column.strip.has(Math.floor(column.at)) && column.strip.has(Math.ceil(column.at)) && column.strip.size <= 8)
  }
})

test('a change the other way turns round, or passes the end of the strip for a new character', () => {
  const rising = rollTo(restColumns('5'), '6', true, 1)
  const back = rollTo(rising, '5', false, 0.5)[0]
  assert.deepEqual([back.at, back.to, strip(back)], [0.5, 0, '56'])
  const other = rollTo(rising, '2', false, 0.5)[0]
  assert.deepEqual([other.at, other.to, strip(other)], [0.5, -1, '256'])
})

test('a character that is already on its way keeps going', () => {
  const columns = rollTo(rollTo(restColumns('19'), '20', true, 1), '21', true, 0.5)
  assert.deepEqual([columns[1].at, columns[1].to, strip(columns[1])], [0.5, 1, '12'])
})

test('digits gained roll in with nothing before them, and digits lost go at once', () => {
  const more = rollTo(restColumns('9.5'), '10.0', true, 1)
  assert.equal(text(more), '10.0')
  assert.deepEqual([rolling(more[3]), strip(more[3])], [true, '1'])
  const fewer = rollTo(restColumns('10.0'), '9.5', false, 1)
  assert.equal(text(fewer), '9.5')
  assert.equal(rollTo(restColumns('25'), '5', false, 1).some(rolling), false)
})

test('frames travel 60% of a character and cross from one to the next; without movement they only fade', () => {
  const column = rollTo(restColumns('0'), '5', true, 1)[0]
  assert.deepEqual(rollFrames(column, 1, true), [{ offset: 0, opacity: 0, transform: 'translateY(60%)' }, { offset: 1, opacity: 1, transform: 'translateY(0%)' }])
  assert.deepEqual(rollFrames(column, 0, false).map(frame => [frame.opacity, frame.transform]), [[1, undefined], [0, undefined]])
  assert.equal(columnAt(column, 0.25), 0.25)
})

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createStills } from '../src/display/stills.ts'

const asker = (stills, key) => {
  const heard = { count: 0 }
  const ask = stills.ask(key, () => { heard.count++ })
  return { heard, ...ask }
}

test('pages with the same shader share one picture, drawn once', () => {
  const stills = createStills()
  const pages = [1, 2, 3].map(() => asker(stills, 'mesh'))
  assert.deepEqual(pages.map(page => page.draws()), [true, false, false])
  stills.drawn('mesh', 'data:mesh')
  assert.deepEqual(pages.map(page => page.draws()), [false, false, false])
  assert.equal(stills.picture('mesh'), 'data:mesh')
  assert.ok(pages.every(page => page.heard.count === 1))
  // A page that comes later has it at once.
  assert.equal(asker(stills, 'mesh').draws(), false)
})

test('one shader draws at a time, so ten backgrounds never hold ten WebGL canvases', () => {
  const stills = createStills()
  const pages = ['a', 'b', 'c'].map(key => asker(stills, key))
  assert.deepEqual(pages.map(page => page.draws()), [true, false, false])
  stills.drawn('a', 'data:a')
  assert.deepEqual(pages.map(page => page.draws()), [false, true, false])
  // One that can't be drawn doesn't hold up the rest.
  stills.drawn('b', undefined)
  assert.equal(stills.picture('b'), undefined)
  assert.deepEqual(pages.map(page => page.draws()), [false, false, true])
})

test('a page that goes away while drawing hands over to the next', () => {
  const stills = createStills()
  const [first, second] = [asker(stills, 'mesh'), asker(stills, 'mesh')]
  first.release()
  assert.equal(second.draws(), true)
  assert.equal(second.heard.count, 1)
})

test('only the latest pictures are kept', () => {
  const stills = createStills(2)
  for (const key of ['a', 'b', 'c']) stills.drawn(key, 'data:' + key)
  assert.deepEqual(['a', 'b', 'c'].map(key => stills.picture(key)), [undefined, 'data:b', 'data:c'])
})

test('a picture no longer kept is let go of, and one that could not be drawn is known', () => {
  const gone = []
  const stills = createStills(2, picture => gone.push(picture))
  for (const key of ['a', 'b', 'c']) stills.drawn(key, 'blob:' + key)
  assert.deepEqual(gone, ['blob:a'])
  stills.drawn('b', 'blob:b2')
  assert.deepEqual(gone, ['blob:a', 'blob:b'])
  const page = asker(stills, 'd')
  assert.equal(page.waits(), true)
  stills.drawn('d', undefined)
  assert.equal(page.waits(), false)
  assert.equal(stills.picture('d'), undefined)
})

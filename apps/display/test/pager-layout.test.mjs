import assert from 'node:assert/strict'
import { test } from 'node:test'
import { paneWindow } from '../src/pager-layout.ts'

const order = ['a', 'b', 'c', '#settings']

test('keeps the current page with its neighbours either side', () => {
  assert.deepEqual(paneWindow({ order, position: 1 }), [{ view: 'b', slot: 0 }, { view: 'a', slot: -1 }, { view: 'c', slot: 1 }])
})

test('has no neighbour past either end; Settings is next after the last page', () => {
  assert.deepEqual(paneWindow({ order, position: 0 }), [{ view: 'a', slot: 0 }, { view: 'b', slot: 1 }])
  assert.deepEqual(paneWindow({ order, position: 2 }), [{ view: 'c', slot: 0 }, { view: 'b', slot: -1 }, { view: '#settings', slot: 1 }])
  assert.deepEqual(paneWindow({ order, position: 3 }), [{ view: '#settings', slot: 0 }, { view: 'c', slot: -1 }])
})

test('an outgoing page takes the side it leaves from while it slides, in place of that neighbour', () => {
  // Home from c: c slides out to the right, so b (a's next) waits off the window.
  assert.deepEqual(paneWindow({ order, position: 0, outgoing: [{ view: 'c', slot: 1 }] }), [{ view: 'a', slot: 0 }, { view: 'c', slot: 1 }])
  // An ordinary step: the outgoing page is the neighbour already.
  assert.deepEqual(paneWindow({ order, position: 2, outgoing: [{ view: 'b', slot: -1 }] }), [{ view: 'c', slot: 0 }, { view: 'b', slot: -1 }, { view: '#settings', slot: 1 }])
})

test('Home stays mounted, parked off the window, wherever the display is', () => {
  assert.deepEqual(paneWindow({ order, position: 3, home: 'a' }), [{ view: '#settings', slot: 0 }, { view: 'c', slot: -1 }, { view: 'a', slot: null }])
  // Home already in the window is not repeated.
  assert.deepEqual(paneWindow({ order, position: 1, home: 'a' }), [{ view: 'b', slot: 0 }, { view: 'a', slot: -1 }, { view: 'c', slot: 1 }])
})

test('drops an outgoing or Home page that is no longer published', () => { // Review Focus 2
  assert.deepEqual(paneWindow({ order: ['a', 'b'], position: 0, outgoing: [{ view: 'gone', slot: -1 }], home: 'gone' }), [{ view: 'a', slot: 0 }, { view: 'b', slot: 1 }])
})

test('an empty order has no panes', () => {
  assert.deepEqual(paneWindow({ order: [], position: 0 }), [])
})

test('pages still sliding out keep their place when a second swipe pages again before they settle', () => { // review: Important 1
  // a → b → c in quick succession: a is still on screen to the left of b, which is to the left of c.
  assert.deepEqual(paneWindow({ order, position: 2, outgoing: [{ view: 'a', slot: -2 }, { view: 'b', slot: -1 }] }),
    [{ view: 'c', slot: 0 }, { view: 'a', slot: -2 }, { view: 'b', slot: -1 }, { view: '#settings', slot: 1 }])
})

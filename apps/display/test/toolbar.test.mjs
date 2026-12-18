import assert from 'node:assert/strict'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'
import { edgeSwipe, startsAtBottomEdge } from '../src/edge-swipe.ts'

// The display toolbar opens only on a swipe up from the bottom edge and shows the dots on a page change, so widgets
// under it always get their taps (HAK-414).

test('a swipe starts in the bottom 32 px, above any safe area', () => {
  assert.equal(startsAtBottomEdge(799, 800), true)
  assert.equal(startsAtBottomEdge(768, 800), true)
  assert.equal(startsAtBottomEdge(767, 800), false)
  // An iPad's Home indicator area (here 20 px) belongs to iOS; the band sits above it and includes it.
  assert.equal(startsAtBottomEdge(750, 800, 20), true)
  assert.equal(startsAtBottomEdge(747, 800, 20), false)
})

test('only a mostly upward move of 32 px is the swipe; a sideways move is a page swipe', () => {
  assert.equal(edgeSwipe(0, -20), 'pending')
  assert.equal(edgeSwipe(4, -32), 'swipe')
  assert.equal(edgeSwipe(30, -34), 'pending')
  assert.equal(edgeSwipe(30, -10), 'other')
  assert.equal(edgeSwipe(0, 12), 'other')
  assert.equal(edgeSwipe(3, 3), 'pending')
})

function pointer(dom, type, x, y, id = 1) {
  const event = new dom.window.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 })
  Object.defineProperties(event, { pointerId: { value: id }, pointerType: { value: 'touch' } })
  return event
}

test('the toolbar opens on a swipe up from the edge, never on a tap, and the next outside press closes it', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const dom = new JSDOM('<!doctype html><div id="root"></div><button id="widget"></button>', { pretendToBeVisual: true })
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, getComputedStyle: dom.window.getComputedStyle, IS_REACT_ACT_ENVIRONMENT: true })
  const React = await import('react')
  const { createRoot } = await import('react-dom/client')
  const { act } = React
  const { useToolbar } = await import('../src/toolbar-state.ts')
  let toolbar
  function Probe({ pinned = false }) { toolbar = useToolbar({ pinned, swipeEnabled: true }); return null }
  const root = createRoot(document.getElementById('root'))
  await act(async () => root.render(React.createElement(Probe)))
  const bottom = window.innerHeight - 4
  const widget = document.getElementById('widget')
  let clicks = 0
  widget.addEventListener('click', () => clicks++)

  // A tap on a widget at the bottom edge is the widget's.
  await act(async () => {
    widget.dispatchEvent(pointer(dom, 'pointerdown', 200, bottom))
    widget.dispatchEvent(pointer(dom, 'pointerup', 200, bottom))
    widget.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }))
  })
  assert.equal(toolbar.mode, 'hidden')
  assert.equal(clicks, 1)

  // A swipe up starting on that widget opens the toolbar, and the widget isn't pressed.
  await act(async () => {
    widget.dispatchEvent(pointer(dom, 'pointerdown', 200, bottom))
    widget.dispatchEvent(pointer(dom, 'pointermove', 202, bottom - 40))
    widget.dispatchEvent(pointer(dom, 'pointerup', 202, bottom - 40))
    widget.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }))
  })
  assert.equal(toolbar.mode, 'open')
  assert.equal(clicks, 1)

  // The next press elsewhere closes it, folding back into the dots, which then fade; the press still reaches the widget.
  await act(async () => {
    widget.dispatchEvent(pointer(dom, 'pointerdown', 200, 300, 2))
    widget.dispatchEvent(pointer(dom, 'pointerup', 200, 300, 2))
    widget.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }))
  })
  assert.equal(toolbar.mode, 'dots')
  assert.equal(clicks, 2)
  await act(async () => t.mock.timers.tick(700))
  assert.equal(toolbar.mode, 'hidden')

  // A swipe up from the middle of the screen does nothing.
  await act(async () => {
    widget.dispatchEvent(pointer(dom, 'pointerdown', 200, 400, 3))
    widget.dispatchEvent(pointer(dom, 'pointermove', 200, 300, 3))
  })
  assert.equal(toolbar.mode, 'hidden')

  // Left alone, the open toolbar folds back into the dots after 4 s, and they fade.
  await act(async () => toolbar.open())
  await act(async () => t.mock.timers.tick(3_900))
  assert.equal(toolbar.mode, 'open')
  await act(async () => t.mock.timers.tick(100))
  assert.equal(toolbar.mode, 'dots')
  await act(async () => t.mock.timers.tick(700))
  assert.equal(toolbar.mode, 'hidden')

  // A page change shows the dots for 1.5 s; an open toolbar stays open.
  await act(async () => toolbar.dots())
  assert.equal(toolbar.mode, 'dots')
  await act(async () => t.mock.timers.tick(1_500))
  assert.equal(toolbar.mode, 'hidden')
  await act(async () => toolbar.open())
  await act(async () => toolbar.dots())
  assert.equal(toolbar.mode, 'open')

  // Pinned (Settings, nothing published) it stays open.
  await act(async () => root.render(React.createElement(Probe, { pinned: true })))
  await act(async () => t.mock.timers.tick(10_000))
  assert.equal(toolbar.mode, 'open')
  await act(async () => root.unmount())
})

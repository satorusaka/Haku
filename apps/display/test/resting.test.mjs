import assert from 'node:assert/strict'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'

// A Full Page Home rests after the idle time, and the first touch only wakes it (doc 35, HAK-379).
test('the display rests after the idle time and the waking touch never reaches the page', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const dom = new JSDOM('<!doctype html><div id="root"></div><button id="control"></button>', { pretendToBeVisual: true })
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true })
  // The waking touch swallows what follows for 600 ms of performance.now(), which the mock timers don't move.
  let now = 0
  const realPerformance = globalThis.performance
  Object.defineProperty(globalThis, 'performance', { value: { now: () => now }, configurable: true })
  t.after(() => Object.defineProperty(globalThis, 'performance', { value: realPerformance, configurable: true }))
  const React = await import('react')
  const { createRoot } = await import('react-dom/client')
  const { act } = React
  const { useResting } = await import('../src/resting.ts')
  let resting = false
  let woken = 0
  function Probe({ enabled }) { resting = useResting(enabled, 60, () => woken++); return null }
  const root = createRoot(document.getElementById('root'))
  await act(async () => root.render(React.createElement(Probe, { enabled: true })))
  assert.equal(resting, false)
  await act(async () => t.mock.timers.tick(59_000))
  assert.equal(resting, false)
  await act(async () => t.mock.timers.tick(1_000))
  assert.equal(resting, true)

  // The waking touch, and the click it leads to, stop before the page.
  let clicks = 0
  const control = document.getElementById('control')
  control.addEventListener('click', () => clicks++)
  await act(async () => {
    control.dispatchEvent(new dom.window.Event('pointerdown', { bubbles: true, cancelable: true }))
    control.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }))
  })
  assert.equal(resting, false)
  assert.equal(woken, 1)
  assert.equal(clicks, 0)
  // Awake, touches reach the page and restart the wait.
  now += 1_000
  await act(async () => t.mock.timers.tick(1_000))
  control.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }))
  assert.equal(clicks, 1)
  await act(async () => t.mock.timers.tick(30_000))
  await act(async () => control.dispatchEvent(new dom.window.Event('pointerdown', { bubbles: true })))
  await act(async () => t.mock.timers.tick(59_000))
  assert.equal(resting, false)
  // Not on a Full Page Home (or idle return off): it never rests.
  await act(async () => root.render(React.createElement(Probe, { enabled: false })))
  await act(async () => t.mock.timers.tick(120_000))
  assert.equal(resting, false)
  await act(async () => root.unmount())
})

// Night dimming shows widgets' Ambient variants at once; a touch wakes them until the display is idle again.
test('a display that rests at once wakes on a touch and rests again after the idle time', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const dom = new JSDOM('<!doctype html><div id="root"></div><button id="control"></button>', { pretendToBeVisual: true })
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true })
  const React = await import('react')
  const { createRoot } = await import('react-dom/client')
  const { act } = React
  const { useResting } = await import('../src/resting.ts')
  const seen = []
  function Probe({ enabled }) { const resting = useResting(enabled, 30, undefined, true); React.useLayoutEffect(() => { seen.push(resting) }); return null }
  const root = createRoot(document.getElementById('root'))
  await act(async () => root.render(React.createElement(Probe, { enabled: false })))
  assert.equal(seen.at(-1), false)
  seen.length = 0
  // Dimming starts: resting from the first committed render, with no awake frame first.
  await act(async () => root.render(React.createElement(Probe, { enabled: true })))
  assert.ok(seen.every(Boolean))
  let clicks = 0
  const control = document.getElementById('control')
  control.addEventListener('click', () => clicks++)
  await act(async () => {
    control.dispatchEvent(new dom.window.Event('pointerdown', { bubbles: true, cancelable: true }))
    control.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }))
  })
  assert.equal(seen.at(-1), false)
  assert.equal(clicks, 0)
  await act(async () => t.mock.timers.tick(30_000))
  assert.equal(seen.at(-1), true)
  // Dimming ends: awake.
  await act(async () => root.render(React.createElement(Probe, { enabled: false })))
  assert.equal(seen.at(-1), false)
  await act(async () => root.unmount())
})

// A normal event shows as a pill while the display is in use, and becomes the full cover once it goes idle (doc 35, HAK-383).
test('the display is in use for the idle time after any touch, and the touch still reaches the page', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const dom = new JSDOM('<!doctype html><div id="root"></div><button id="control"></button>', { pretendToBeVisual: true })
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true })
  const React = await import('react')
  const { createRoot } = await import('react-dom/client')
  const { act } = React
  const { useInUse } = await import('../src/resting.ts')
  let inUse = true
  function Probe() { inUse = useInUse(30); return null }
  const root = createRoot(document.getElementById('root'))
  await act(async () => root.render(React.createElement(Probe)))
  assert.equal(inUse, false)
  let downs = 0
  const control = document.getElementById('control')
  control.addEventListener('pointerdown', () => downs++)
  await act(async () => { control.dispatchEvent(new dom.window.Event('pointerdown', { bubbles: true })) })
  assert.equal(inUse, true)
  assert.equal(downs, 1)
  await act(async () => t.mock.timers.tick(29_000))
  assert.equal(inUse, true)
  await act(async () => t.mock.timers.tick(1_000))
  assert.equal(inUse, false)
  await act(async () => root.unmount())
})

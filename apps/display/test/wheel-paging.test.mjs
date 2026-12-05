import { test, mock } from 'node:test'
import assert from 'node:assert/strict'

const { createWheelPaging } = await import('../src/wheel-paging.ts')

function setup() {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  const drags = []
  const releases = []
  const paging = createWheelPaging({ width: () => 800, onDrag: px => drags.push(px), onRelease: step => releases.push(step) })
  let now = 0
  /** Sends one wheel event `dt` ms after the last. */
  const send = (dt, event) => {
    mock.timers.tick(dt)
    now += dt
    return paging.wheel({ deltaY: 0, deltaMode: 0, ...event, timeStamp: now })
  }
  return { drags, releases, send, quiet: ms => { mock.timers.tick(ms); now += ms } }
}

test('a quick two-finger swipe left pages forward once the fingers stop', t => {
  const { drags, releases, send, quiet } = setup()
  t.after(() => mock.timers.reset())
  for (let i = 0; i < 10; i++) assert.equal(send(10, { deltaX: 12 }), true)
  assert.equal(drags.at(-1), -120)
  assert.deepEqual(releases, [])
  quiet(130)
  assert.deepEqual(releases, [1])
})

test('a slow short swipe snaps back', t => {
  const { releases, send, quiet } = setup()
  t.after(() => mock.timers.reset())
  for (let i = 0; i < 20; i++) send(30, { deltaX: 2 })
  quiet(130)
  assert.deepEqual(releases, [0])
})

test('vertical scrolling is left alone', t => {
  const { drags, send } = setup()
  t.after(() => mock.timers.reset())
  assert.equal(send(10, { deltaX: 3, deltaY: 20 }), false)
  assert.deepEqual(drags, [])
})

test('a mouse wheel that scrolls by lines is left alone', t => {
  const { send } = setup()
  t.after(() => mock.timers.reset())
  assert.equal(send(10, { deltaX: 3, deltaMode: 1 }), false)
})

test('the momentum tail after a release never pages a second time', t => {
  const { releases, send, quiet } = setup()
  t.after(() => mock.timers.reset())
  for (let i = 0; i < 10; i++) send(10, { deltaX: 12 })
  quiet(130)
  // macOS keeps sending decaying deltas after the fingers lift.
  for (let i = 0; i < 20; i++) assert.equal(send(16, { deltaX: 10 - i * 0.4 }), true)
  quiet(300)
  assert.deepEqual(releases, [1])
  // After a real pause, a new swipe pages again.
  for (let i = 0; i < 10; i++) send(10, { deltaX: 12 })
  quiet(130)
  assert.deepEqual(releases, [1, 1])
})

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createMinuteClock, documentMinuteClock } from '../src/v3/minute-clock.ts'

function setup() {
  const document = Object.assign(new EventTarget(), {
    visibilityState:'visible', defaultView:new EventTarget(),
  })
  const pending = new Map()
  let time = 63000
  const clock = createMinuteClock(document,() => time,(run,delay) => {
    const id = Symbol()
    pending.set(id,{run,delay})
    return () => pending.delete(id)
  })
  const setTime = now => { time = now }
  const delays = () => [...pending.values()].map(task => task.delay)
  const runTimer = () => {
    assert.equal(pending.size,1)
    const [[key,{run}]] = pending
    pending.delete(key)
    run()
  }
  return {document,clock,setTime,delays,runTimer}
}

test('minute clock is lazy, shared and aligned to the next wall boundary', () => {
  const {clock,setTime,delays,runTimer} = setup()
  const first = [], second = []
  assert.deepEqual(delays(),[])
  assert.equal(clock.getSnapshot(),undefined)
  const unsubscribeFirst = clock.subscribe(() => first.push(clock.getSnapshot()))
  const unsubscribeSecond = clock.subscribe(() => second.push(clock.getSnapshot()))

  assert.deepEqual(delays(),[57000])
  assert.deepEqual(first,[60000])
  assert.equal(clock.getSnapshot(),60000)

  setTime(120050)
  runTimer()
  assert.deepEqual(delays(),[59950])
  assert.deepEqual(first,[60000,120000])
  assert.deepEqual(second,[120000])
  unsubscribeFirst()
  assert.deepEqual(delays(),[59950])
  unsubscribeSecond()
  assert.deepEqual(delays(),[])
  assert.equal(clock.getSnapshot(),undefined)
})

test('hidden clocks pause and recover from authoritative time on visibility and focus', () => {
  const {document,clock,setTime,delays,runTimer} = setup()
  document.visibilityState = 'hidden'
  const snapshots = []
  const unsubscribe = clock.subscribe(() => snapshots.push(clock.getSnapshot()))
  assert.deepEqual(delays(),[])
  assert.equal(clock.getSnapshot(),undefined)

  document.visibilityState = 'visible'
  setTime(541000)
  document.dispatchEvent(new Event('visibilitychange'))
  assert.deepEqual(delays(),[59000])
  assert.deepEqual(snapshots,[540000])

  document.visibilityState = 'hidden'
  document.dispatchEvent(new Event('visibilitychange'))
  assert.deepEqual(delays(),[])
  setTime(1200500)
  document.defaultView.dispatchEvent(new Event('focus'))
  assert.deepEqual(snapshots,[540000])

  document.visibilityState = 'visible'
  document.dispatchEvent(new Event('visibilitychange'))
  assert.deepEqual(snapshots,[540000,1200000])
  assert.deepEqual(delays(),[59500])

  setTime(1320000)
  runTimer()
  assert.deepEqual(snapshots,[540000,1200000,1320000])
  setTime(240001)
  document.defaultView.dispatchEvent(new Event('focus'))
  assert.deepEqual(snapshots,[540000,1200000,1320000,240000])
  assert.deepEqual(delays(),[59999])

  unsubscribe()
  document.dispatchEvent(new Event('visibilitychange'))
  document.defaultView.dispatchEvent(new Event('pageshow'))
  assert.deepEqual(delays(),[])
})

test('opt-in consumers share one clock per document', () => {
  const {document} = setup()
  const another = setup().document
  assert.equal(documentMinuteClock(document,true),documentMinuteClock(document,true))
  assert.notEqual(documentMinuteClock(document,true),documentMinuteClock(another,true))
  const disabled = documentMinuteClock(document,false)
  const unsubscribe = disabled.subscribe(() => assert.fail('Disabled clock notified'))
  assert.equal(disabled.getSnapshot(),undefined)
  unsubscribe()
})

// Loading skeletons (doc 30, HAK-282): when a skeleton shows and goes, and what it redacts.
import test from 'node:test'
import assert from 'node:assert/strict'
import { chosenBy, isLine, drawsOwnLoading, loadingPhase, loadingTimeoutMs, nextChange, readsInputs, redacts, skeletonDelayMs, skeletonMinimumMs } from '../src/widgets/skeleton.ts'
import lamp from '../../../examples/widgets/lamp.ts'

test('a skeleton waits 300 ms, stays at least 300 ms, and gives up at 10 s', () => {
  const since = 1_000
  assert.deepEqual(loadingPhase({}, false, since), { phase:'ready', reveal:false })
  assert.deepEqual(loadingPhase({ since }, true, since + skeletonDelayMs - 1), { phase:'waiting' })
  assert.deepEqual(loadingPhase({ since }, true, since + skeletonDelayMs), { phase:'skeleton' })
  assert.deepEqual(loadingPhase({ since }, true, since + loadingTimeoutMs), { phase:'timedOut' })
  // Data inside the delay: no skeleton ever showed, so no fade either.
  assert.deepEqual(loadingPhase({ since, doneAt: since + 100 }, false, since + 100), { phase:'ready', reveal:false })
  // Data just after the skeleton appeared: it holds its minimum, then the content fades in.
  const shownAt = since + skeletonDelayMs
  assert.deepEqual(loadingPhase({ since, shownAt, doneAt: shownAt + 50 }, false, shownAt + 50), { phase:'skeleton' })
  assert.deepEqual(loadingPhase({ since, shownAt, doneAt: shownAt + 50 }, false, shownAt + skeletonMinimumMs), { phase:'ready', reveal:true })
})

test('the phase timer wakes at the next boundary only', () => {
  assert.equal(nextChange({ since: 0 }, true, 0), skeletonDelayMs)
  assert.equal(nextChange({ since: 0 }, true, skeletonDelayMs), loadingTimeoutMs)
  assert.equal(nextChange({ since: 0 }, true, loadingTimeoutMs), undefined)
  assert.equal(nextChange({ since: 0, shownAt: 400 }, false, 500), 400 + skeletonMinimumMs)
  assert.equal(nextChange({}, false, 500), undefined)
})

test('a skeleton redacts input data, keeps literals, settings and host scopes, and honours redact:false', () => {
  const redaction = { inputs: new Set(['light', '$clock']), rows: false }
  const text = { type: 'text', text: 'x' }
  assert.equal(redacts(redaction, text, { ref: 'light.level' }), true)
  assert.equal(redacts(redaction, text, { ref: '$clock.time' }), true)
  assert.equal(redacts(redaction, text, { ref: '$settings.label' }), false)
  assert.equal(redacts(redaction, text, 'Living room'), false)
  assert.equal(redacts(redaction, { ...text, redact: false }, { ref: 'light.level' }), false)
  assert.equal(redacts(undefined, text, { ref: 'light.level' }), false)
  // Inside a redacted list, every row field is data; host scopes still are not.
  const rows = { ...redaction, rows: true }
  assert.equal(redacts(rows, text, { ref: '$event.title' }), true)
  assert.equal(redacts(rows, text, { ref: '$settings.label' }), false)
  assert.equal(readsInputs(redaction, { type: 'scene', marks: [{ value: { ref: 'light.level' } }] }), true)
  assert.equal(readsInputs(redaction, { type: 'scene', redact: false, marks: [{ value: { ref: 'light.level' } }] }), false)
})

test('words shown because of a redacted value are redacted too; presence checks are not', () => {
  const redaction = { inputs: new Set(['zone']), rows: false }
  const chosen = chosenBy(redaction, [{ field: { ref: 'zone.fanMode' }, equals: 'auto' }])
  assert.equal(chosen.chosen, true)
  assert.equal(redacts(chosen, { type: 'value', value: 'Auto' }, 'Auto'), true)
  assert.equal(chosenBy(redaction, [{ field: { ref: 'zone.fanModes' }, present: true }]), redaction)
  assert.equal(chosenBy(redaction, [{ field: { ref: '$settings.show' }, equals: 'icon' }]), redaction)
  assert.equal(chosenBy(redaction, [{ any: [{ field: { ref: 'zone.mode' }, equals: 'cool' }] }]).chosen, true)
})

test('a widget that reads $status.loading draws its own loading look', () => {
  assert.equal(drawsOwnLoading(lamp.layouts.find(layout => layout.footprint === '2x2, 2x3, 2x4')), false)
  const own = { ...lamp, layouts: lamp.layouts.map(layout => ({ ...layout, root: { type: 'text', text: 'Loading', when: [{ field: { ref: '$status.loading' }, equals: true }] } })) }
  assert.equal(drawsOwnLoading(own.layouts.find(layout => layout.footprint === '2x2, 2x3, 2x4')), true)
})

test('a row of words with waiting data in it is one line; a row with other nodes or no data is not', () => {
  const redaction = { inputs: new Set(['zone']), rows: false }
  const words = [{ type: 'text', text: 'Cool', when: [{ field: { ref: 'zone.mode' }, equals: 'cool' }] }, { type: 'text', text: '· now' },
    { type: 'value', value: { ref: 'zone.current' } }]
  assert.equal(isLine(words, redaction), true)
  assert.equal(isLine([{ type: 'text', text: 'Target' }, { type: 'text', text: '°C' }], redaction), false)
  assert.equal(isLine([...words, { type: 'icon', name: 'bolt' }], redaction), false)
  assert.equal(isLine(words, undefined), false)
})

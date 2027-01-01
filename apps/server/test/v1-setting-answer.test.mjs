// What a module's `options` may answer for a setting's search (HAK-842), and what Haku keeps of it.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readSettingAnswer } from '@haku/extension-host/setting-answer'

const airport = key => ({ key, label: key, type: 'choice', search: true })
const setting = { key: 'flights', label: 'Flights', type: 'choices', forms: [
  { key: 'number', label: 'Number', fields: [{ key: 'number', label: 'Number' }, { key: 'date', label: 'Leaves on', type: 'date' }] },
  { key: 'route', label: 'Route', fields: [airport('from'), airport('to'), { key: 'date', label: 'Leaves on', type: 'date' }] },
] }
const place = code => ({ value: code, label: code })

test('a plain list stays valid, and what Studio can’t show is left out and said', () => {
  const { answer, problems } = readSettingAnswer(setting, 'number', [{ value: 'a', label: ' A ', meta: '1 km', more: 1 }, { value: 'a', label: 'Again' }, { value: 'b' }])
  assert.deepEqual(answer, { options: [{ value: 'a', label: 'A', meta: '1 km' }] })
  assert.equal(problems.length, 2)
  assert.throws(() => readSettingAnswer(setting, 'number', 'no'), /a list, or an object with options/)
})

test('a match can show its two ends and what may follow it', () => {
  const journey = { value: 'x', code: 'TR805', note: 'Scoot', label: 'Tokyo to Singapore', start: { text: '02:15', note: 'HND' }, end: { text: '08:40', note: 'SIN' }, length: '7h 25m' }
  const next = { label: 'Add the way back', detail: 'Singapore to Tokyo', form: 'route' }
  const { answer, problems } = readSettingAnswer(setting, 'number', [{ ...journey, next: { ...next, fields: { from: place('SIN'), to: place('HND') } } }])
  assert.deepEqual(problems, [])
  assert.deepEqual(answer.options, [{ ...journey, next: { ...next, fields: { from: JSON.stringify(place('SIN')), to: JSON.stringify(place('HND')) } } }])
  // One end alone is no journey, and a follow-up fills in fields its form has.
  const wrong = readSettingAnswer(setting, 'number', [{ value: 'x', label: 'X', start: { text: '02:15' }, next: { label: 'Back', form: 'route', fields: { seat: '1A' } } }])
  assert.deepEqual(wrong.answer.options, [{ value: 'x', label: 'X' }])
  assert.equal(wrong.problems.length, 2)
})

test('no match can come with words and values to try', () => {
  const message = 'TR805 doesn’t leave on 11 February.'
  const { answer, problems } = readSettingAnswer(setting, 'number', { options: [], message, try: [{ date: '2027-02-12' }, { date: '2027-02-31' }, { date: null }] })
  assert.deepEqual(answer, { options: [], message, try: [{ date: '2027-02-12' }] })
  assert.equal(problems.length, 2)
  // Without a form there is nothing to fill in.
  assert.equal(readSettingAnswer({ key: 'stops', label: 'Stops', type: 'choices' }, null, { options: [], try: [{ a: 'b' }] }).answer.try, undefined)
})

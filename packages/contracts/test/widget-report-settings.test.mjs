// The settings a widget passes to its extension for one input's report (HAK-723).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { reportSettingsFor, validateManifest } from '@haku/contracts/widgets'

const settings = {
  sort: { kind: 'choice', label: 'Sort', default: 'title', options: [{ value: 'title', label: 'Title' }, { value: 'new', label: 'New' }] },
  lists: { kind: 'list', label: 'Lists', default: ['a'], max: 2, options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }] },
  icon: { kind: 'icon', label: 'Icon', default: 'home' },
}
const problems = (input, capability = 'sensor.number.v1', extra = {}) => validateManifest({ formatVersion: 1, kind: 'widget', key: 'demo.list', release: '1.0.0', title: 'List', settings,
  inputs: { list: { capability, ...input } }, layouts: [{ footprint: '4x2', root: { type: 'icon', name: 'home' } }], ...extra })
  .filter(item => item.severity === 'error').map(item => item.code + ' ' + item.path)

test('an input names the widget’s own settings, each once, and of a kind that means something without it', () => {
  assert.deepEqual(problems({ settings: ['sort', 'lists'] }), [])
  assert.deepEqual(problems({ settings: ['sort', 'nope', 'icon', 'sort'] }), [1, 2, 3].map(index => 'REPORT_SETTINGS /inputs/list/settings/' + index))
  assert.ok(problems({ settings: [] }).length)
})

test('only an input that reads one resource’s current report passes settings', () => {
  assert.deepEqual(problems({ settings: ['sort'], multiple: { max: 2 } }), ['REPORT_SETTINGS /inputs/list/settings'])
  assert.deepEqual(problems({ settings: ['sort'], range: { span: 'week', maxItems: 5 } }, 'calendar.range.v1'), ['REPORT_SETTINGS /inputs/list/settings'])
})

test('the extension gets the Owner’s values, and the defaults of the rest', () => {
  assert.deepEqual(reportSettingsFor({ settings: ['sort', 'lists'] }, { lists: ['b'], icon: 'bed' }, settings), { sort: 'title', lists: ['b'] })
  assert.deepEqual(reportSettingsFor({ settings: ['lists'] }, {}, settings), { lists: ['a'] })
  assert.equal(reportSettingsFor({}, { sort: 'new' }, settings), undefined)
})

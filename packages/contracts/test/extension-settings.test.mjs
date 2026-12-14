// Setting types for extension connections (HAK-233).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { adapterSettingDefault, adapterSettingValueIssue, parseAdapterSettingValue, readSettingAddress, v1ExtensionManifestSchema } from '../src/index.ts'

const base = { formatVersion: 1, id: 'example.nas', title: 'NAS', repository: 'example/nas', version: '1.0.0', compatibility: { serverMajor: 1 }, widgets: [] }
const withSettings = settings => ({ ...base, adapter: { settings } })
const issues = input => {
  const result = v1ExtensionManifestSchema.safeParse(input)
  return result.success ? [] : result.error.issues.map(issue => issue.path.join('/'))
}

test('each setting type declares only its own options', () => {
  assert.deepEqual(issues(withSettings([
    { key: 'units', label: 'Units', type: 'choice', options: [{ value: 'c', label: 'Celsius' }, { value: 'f', label: 'Fahrenheit' }], default: 'c' },
    { key: 'every', label: 'Refresh every', type: 'number', min: 1, max: 60, step: 1, unit: 'min', default: 5 },
    { key: 'history', label: 'Keep history', type: 'toggle', default: true },
    { key: 'host', label: 'Address', type: 'address', help: 'Where your NAS answers.' },
    { key: 'apiKey', label: 'API key', secret: true },
  ])), [])
  const parsed = v1ExtensionManifestSchema.parse(withSettings([{ key: 'apiKey', label: 'API key' }]))
  assert.equal(parsed.adapter.settings[0].type, 'text')
  const cases = {
    'adapter/settings/0/options': [{ key: 'a', label: 'A', type: 'choice' }],
    'adapter/settings/0/options ': [{ key: 'a', label: 'A', options: [{ value: 'x', label: 'X' }, { value: 'y', label: 'Y' }] }],
    'adapter/settings/0/options  ': [{ key: 'a', label: 'A', type: 'choice', options: [{ value: 'x', label: 'X' }, { value: 'x', label: 'Y' }] }],
    'adapter/settings/0/secret': [{ key: 'a', label: 'A', type: 'number', secret: true }],
    'adapter/settings/0/min': [{ key: 'a', label: 'A', type: 'text', min: 1 }],
    'adapter/settings/0/max': [{ key: 'a', label: 'A', type: 'number', min: 5, max: 1 }],
    'adapter/settings/0/default': [{ key: 'a', label: 'A', type: 'number', min: 1, max: 5, default: 9 }],
    'adapter/settings/0/default ': [{ key: 'a', label: 'A', type: 'toggle', default: 'yes' }],
    'adapter/settings/0/default  ': [{ key: 'a', label: 'A', default: 'x' }],
  }
  for (const [path, settings] of Object.entries(cases)) assert.ok(issues(withSettings(settings)).includes(path.trim()), `${path}: ${issues(withSettings(settings))}`)
})

test('a local device setting holds an address', () => {
  const manifest = type => ({
    ...base, adapter: { settings: [{ key: 'host', label: 'Address', ...type }] },
    runtime: { module: { path: 'runtime/module.js', sha256: 'a'.repeat(64) }, local: [{ setting: 'host', protocols: ['http'], purpose: 'NAS' }] },
  })
  assert.deepEqual(issues(manifest({ type: 'address' })), [])
  assert.deepEqual(issues(manifest({})), [])
  assert.deepEqual(issues(manifest({ type: 'toggle' })), ['runtime/local/0/setting'])
})

test('values are checked against their type and reach modules parsed', () => {
  const choice = { label: 'Units', type: 'choice', options: [{ value: 'c' }, { value: 'f' }] }
  const number = { label: 'Every', type: 'number', min: 1, max: 60, step: 0.5 }
  const toggle = { label: 'History', type: 'toggle' }
  const address = { label: 'Address', type: 'address' }
  assert.equal(adapterSettingValueIssue(choice, 'c'), undefined)
  assert.match(adapterSettingValueIssue(choice, 'k'), /Choose one/)
  assert.equal(adapterSettingValueIssue(number, '2.5'), undefined)
  assert.match(adapterSettingValueIssue(number, '2.25'), /steps of 0.5/)
  assert.match(adapterSettingValueIssue(number, '0'), /at least 1/)
  assert.match(adapterSettingValueIssue(number, '1e3'), /is a number/)
  assert.equal(adapterSettingValueIssue(toggle, 'false'), undefined)
  assert.match(adapterSettingValueIssue(toggle, 'yes'), /on or off/)
  for (const value of ['192.168.1.20:8080', 'https://nas.local', 'nas.lan', '[fd00::1]:1883']) assert.equal(adapterSettingValueIssue(address, value), undefined, value)
  for (const value of ['https://user:pw@nas.local', 'nas local', 'http://']) assert.ok(adapterSettingValueIssue(address, value), value)
  assert.equal(adapterSettingValueIssue({ label: 'Name' }, 'anything'), undefined)
  assert.equal(readSettingAddress('mqtts://broker.lan').scheme, 'mqtts')
  assert.equal(parseAdapterSettingValue(number, '2.5'), 2.5)
  assert.equal(parseAdapterSettingValue(toggle, 'true'), true)
  assert.equal(parseAdapterSettingValue({}, '7'), '7')
  assert.equal(adapterSettingDefault(toggle), 'false')
  assert.equal(adapterSettingDefault({ ...number, default: 5 }), '5')
})

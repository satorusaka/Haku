import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { v2ReportValidator, v2SettingDefaults, v2StandardCapabilities as standardCapabilities, v2WeatherConditions, v2WidgetPackageSchema, v2WidgetPackageSchemaFor as schemaFor } from '@haku/contracts'
import { bind, Choice, choice, DrawerStepper, DrawerToggle, item, More, ne, Pair, Section, Segmented, templates, defineCapability, defineWidget, format, fromInput, GridRepeat, Repeat, Text, hourCycle, HStack, Icon, icon, Label, list, number, optionIcons, palette, ramp, scale, setting, Shape, text, Toggle, toggle, validate, Value, VStack } from '@haku/sdk'
import builtins from '@haku/sdk/builtins'
import { previewCapabilities, previewState } from '../src/preview-data.ts'

const cli = fileURLToPath(new URL('../src/cli.ts', import.meta.url))

test('the built-in widgets are valid version 2 packages', () => {
  for (const { package: pkg } of Object.values(builtins)) {
    const result = v2WidgetPackageSchema.safeParse(pkg)
    assert.ok(result.success, `${pkg.key}: ${JSON.stringify(result.error?.issues)}`)
  }
  assert.deepEqual(Object.values(builtins).map(widget => widget.package.key), ['haku.light', 'haku.clock', 'haku.date', 'haku.text', 'haku.media', 'haku.calendar', 'haku.climate', 'haku.weather',
    'haku.switch', 'haku.icon-switch', 'haku.slider', 'haku.stepper', 'haku.button', 'haku.mode', 'haku.readout', 'haku.status',
    'haku.blind', 'haku.cover', 'haku.garage', 'haku.lamp', 'haku.warmth', 'haku.fan', 'haku.forecast', 'haku.hourly', 'haku.daily'])
})

test('builders compile to the package format and keep preview data out of it', () => {
  const widget = defineWidget({
    key: 'example.lamp', release: '1.0.0', title: 'Lamp', inputs: { light: 'light.power.v1' }, settings: { label: text('Name', 'Lamp') },
    layouts: { '2x2': VStack([Label(setting('label')), Value(format.percent(bind('light.level')), { accent: true }), Toggle('light', 'setPower', bind('light.isOn'))]) },
    preview: { inputs: { light: { isOn: true, level: 40 } } },
  })
  assert.deepEqual(widget.package.inputs, { light: { capability: 'light.power.v1' } })
  assert.equal(widget.package.layouts[0].footprint, '2x2')
  assert.equal('preview' in widget.package, false)
  assert.deepEqual(validate(widget.package), [])
})

test('extension widgets validate against the capabilities they bring', () => {
  const graph = defineWidget({
    key: 'github.contributions', release: '1.0.0', title: 'Contributions', inputs: { contrib: 'github.contributions.v1' },
    palette: { leaf: { light: '#1a7f37', dark: '#3fb950' } },
    layouts: { '4x2': VStack([HStack([Icon('integration_instructions'), Label('GitHub')]),
      GridRepeat('contrib.days', { limit: 371, flow: 'column', lines: 7, cell: Shape('roundedSquare', ramp('leaf', scale(bind('item.count'), [0, 8], 5), 5)) })]) },
  })
  assert.deepEqual(validate(graph.package), [{ path: 'inputs.contrib.capability', message: 'Unknown capability github.contributions.v1.' }])
  assert.deepEqual(validate(graph.package, { 'github.contributions.v1': { report: { type: 'object', properties: { total: { type: 'integer' }, days: { type: 'array', maxItems: 371, items: { type: 'object', properties: { count: { type: 'integer' } } } } } }, actions: {} } }), [])
  assert.equal(palette('leaf').palette, 'leaf')
})

test('haku-widget build writes valid packages and check reports issues', () => {
  const dir = mkdtempSync(join(tmpdir(), 'haku-sdk-'))
  const out = execFileSync(process.execPath, [cli, 'build', fileURLToPath(new URL('../builtins/index.ts', import.meta.url)), '--out', dir], { encoding: 'utf8' })
  assert.match(out, /✔ haku\.light \d+\.\d+\.\d+ \(1x1, 2x1, 1x2, 2x2, 4x1, 4x2\)/)
  const light = JSON.parse(readFileSync(join(dir, 'haku.light.widget.json'), 'utf8'))
  assert.equal(light.formatVersion, 2)
  const bad = join(dir, 'bad.ts')
  const sdk = new URL('../src/index.ts', import.meta.url).href
  writeFileSync(bad, `import { defineWidget, Toggle, bind } from '${sdk}'
export default defineWidget({ key: 'example.bad', release: '1', title: 'Bad', inputs: { light: 'light.power.v1' }, layouts: { '2x2': Toggle('light', 'explode', bind('light.isOn')) } })\n`)
  assert.throws(() => execFileSync(process.execPath, [cli, 'check', bad], { encoding: 'utf8', stdio: 'pipe', cwd: fileURLToPath(new URL('..', import.meta.url)) }),
    error => /layouts\.0\.root\.action: light\.power\.v1 has no action explode\./.test(error.stderr))
})

test('haku-widget check reads capability files and reports schema problems', () => {
  const dir = mkdtempSync(join(tmpdir(), 'haku-sdk-caps-'))
  const sdk = new URL('../src/index.ts', import.meta.url).href
  const entry = join(dir, 'graph.ts')
  writeFileSync(entry, `import { defineWidget, VStack, Value, Button, bind } from '${sdk}'
export default defineWidget({ key: 'example.graph', release: '1', title: 'Graph', inputs: { contrib: 'example.contributions.v1' },
  layouts: { '2x2': VStack([Value(bind('contrib.total')), Button('contrib', 'refresh')]) } })\n`)
  const capability = join(dir, 'contributions.capability.json')
  const definition = { name: 'example.contributions.v1', report: { type: 'object', properties: { total: { type: 'integer' } } }, actions: { refresh: { args: { type: 'object', properties: {} } } } }
  writeFileSync(capability, JSON.stringify(definition))
  const cwd = fileURLToPath(new URL('..', import.meta.url))
  assert.match(execFileSync(process.execPath, [cli, 'check', entry, '--capabilities', capability], { encoding: 'utf8', cwd }), /✔ example\.graph/)
  writeFileSync(capability, JSON.stringify({ ...definition, report: { type: 'object', properties: { name: { type: 'string' } } } }))
  assert.throws(() => execFileSync(process.execPath, [cli, 'check', entry, '--capabilities', capability], { encoding: 'utf8', stdio: 'pipe', cwd }),
    error => /report\.properties\.name\.maxLength/.test(error.stderr))
})

test('defineCapability builds typed controls, and widgets carry the capabilities they were given', () => {
  const calendar = defineCapability({
    name: 'example.contributions.calendar.v1',
    report: { type: 'object', properties: { total: { type: 'integer', minimum: 0 }, login: { type: 'string', maxLength: 39 } } },
    actions: { refresh: { args: { type: 'object', properties: {} } }, setRange: { args: { type: 'object', properties: { weeks: { type: 'integer', minimum: 1, maximum: 53 } }, required: ['weeks'] } } },
  })
  const contrib = calendar.input('contrib')
  const widget = defineWidget({
    key: 'example.contributions.calendar', release: '1.0.0', title: 'Contributions', inputs: { contrib: calendar },
    layouts: { '2x2': VStack([Value(contrib.bind('total')), contrib.Button('refresh', { icon: 'refresh' }), contrib.Button('setRange', { args: { weeks: 4 }, label: 'Month' })]) },
  })
  assert.deepEqual(widget.package.inputs, { contrib: { capability: 'example.contributions.calendar.v1' } })
  assert.deepEqual(widget.capabilities, [calendar.definition])
  assert.deepEqual(widget.package.layouts[0].root.children.slice(1), [
    { type: 'button', icon: { name: 'refresh' }, input: 'contrib', action: 'refresh' },
    { type: 'button', args: { weeks: 4 }, label: 'Month', input: 'contrib', action: 'setRange' },
  ])
  assert.deepEqual(validate(widget.package, { [calendar.name]: calendar.definition }), [])
})

test('the preview fills inputs without sample data from the report schema and offers every action', () => {
  const calendar = defineCapability({
    name: 'example.contributions.calendar.v1',
    report: { type: 'object', required: ['login', 'days'], properties: {
      login: { type: 'string', maxLength: 39 },
      days: { type: 'array', maxItems: 371, items: { type: 'object', properties: { count: { type: 'integer', minimum: 0, maximum: 20 } } } },
    } },
    actions: { refresh: { args: { type: 'object', properties: {} } } },
  })
  const widget = defineWidget({
    key: 'example.contributions.calendar', release: '1.0.0', title: 'Contributions', inputs: { contrib: calendar, light: 'light.power.v1' },
    layouts: { '2x2': Value(bind('contrib.login')) }, preview: { inputs: { light: { isOn: false } } },
  })
  const capabilities = previewCapabilities(widget)
  const state = previewState(widget, capabilities, new Date('2026-11-30T00:00:00Z'))
  const report = state.inputs.contrib.value
  assert.equal(state.inputs.contrib.availability, 'ready')
  assert.equal(report.login, 'Login')
  assert.equal(report.days.length, 371)
  assert.ok(new Set(report.days.map(day => day.count)).size > 5, 'list samples vary')
  assert.ok(v2ReportValidator(calendar.definition).safeParse(report).success)
  assert.deepEqual(state.inputs.light.value, { isOn: false }, 'preview data wins over samples')
  assert.deepEqual(previewState(widget, capabilities, new Date(0)).inputs.contrib.value, report, 'samples are the same on every reload')
  assert.deepEqual(state.availableActions, [{ inputKey: 'contrib', action: 'refresh' }, { inputKey: 'light', action: 'setPower' }, { inputKey: 'light', action: 'setLevel' }])
})

test('haku-widget build writes the entry\'s own capability files and checks against a dependency\'s manifest', () => {
  const dir = mkdtempSync(join(tmpdir(), 'haku-sdk-own-'))
  const sdk = new URL('../src/index.ts', import.meta.url).href
  const cwd = fileURLToPath(new URL('..', import.meta.url))
  const entry = join(dir, 'feed.ts')
  writeFileSync(entry, `import { defineCapability, defineWidget, Value } from '${sdk}'
const feed = defineCapability({ name: 'example.feed.items.v1', report: { type: 'object', properties: { count: { type: 'integer' } } }, actions: {} })
export default { feed, widget: defineWidget({ key: 'example.feed', release: '1', title: 'Feed', inputs: { items: feed, contrib: 'example.contributions.calendar.v1' },
  layouts: { '2x2': Value(feed.input('items').bind('count')) } }) }\n`)
  assert.throws(() => execFileSync(process.execPath, [cli, 'check', entry], { encoding: 'utf8', stdio: 'pipe', cwd }),
    error => /inputs\.contrib\.capability: Unknown capability example\.contributions\.calendar\.v1\./.test(error.stderr))
  const dependency = fileURLToPath(new URL('../../../examples/extension-contributions/release/haku-extension.json', import.meta.url))
  const out = join(dir, 'dist')
  const printed = execFileSync(process.execPath, [cli, 'build', entry, '--out', out, '--capabilities', dependency], { encoding: 'utf8', cwd })
  assert.match(printed, /✔ example\.feed\.items\.v1 \(no actions\)\n✔ example\.feed 1/)
  assert.deepEqual(readdirSync(out).sort(), ['example.feed.items.v1.capability.json', 'example.feed.widget.json'])
  assert.deepEqual(JSON.parse(readFileSync(join(out, 'example.feed.items.v1.capability.json'), 'utf8')).name, 'example.feed.items.v1')
})

test('target-size warnings flag targets under the floor, outside the tile or packed past three per 2u (ADR-032)', async () => {
  const { targetRowsFit, targetWarnings } = await import('../src/target-size.ts')
  const tile = { left: 0, top: 0, width: 305.6, height: 146.67 }
  const cell = 70.4
  const row = (count, width) => Array.from({ length: count }, (_, i) => ({ left: 120 + i * width, top: 70, width, height: 70 }))
  // Media: three targets in a little under 2u is fine.
  assert.deepEqual(targetWarnings(tile, row(3, 47.6), cell), [])
  assert.match(targetWarnings(tile, row(3, 30), cell).join(' '), /under the 44 px floor/)
  assert.match(targetWarnings(tile, row(4, 44), cell).join(' '), /4 targets share 176 px/)
  assert.match(targetWarnings(tile, [{ left: 290, top: 70, width: 44, height: 44 }], cell).join(' '), /outside the tile/)
  assert.match(targetWarnings(tile, row(1, 43.2), cell, 0.75).join(' '), /43.2 × 70 px, under the 44 px floor/)
  assert.deepEqual(targetWarnings(tile, row(1, 44), cell, 2), [])
  assert.equal(targetRowsFit(220, 88, [5, 4]), true)
  assert.equal(targetRowsFit(219.9, 88, [5, 4]), false)
  assert.equal(targetRowsFit(220, 87.9, [5, 4]), false)
  assert.equal(targetRowsFit(0, 0, []), true)
})

test('target measurement includes each segmented button', async () => {
  const { measureTargets } = await import('../src/target-size.ts')
  const target = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 43, height: 44 }) }
  const tile = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
    querySelectorAll: selector => selector.split(', ').includes('.hd2-segment') ? [target] : [] }
  assert.match(measureTargets(tile, 50).join(' '), /43 × 44 px, under the 44 px floor/)
})

test('the Segmented Control template adds footprints and keeps the Mode row compatible', async () => {
  const { bind, templates } = await import('@haku/sdk')
  const options = { input: 'control', action: 'setMode', value: bind('control.mode'), options: 'control.modes' }
  const layouts = templates.SegmentedControl(options)
  assert.deepEqual(layouts['4x1'], templates.Mode(options)['4x1'])
  assert.deepEqual(Object.fromEntries(Object.entries(layouts).map(([footprint, root]) => [footprint, root.limit])),
    { '4x1': 5, '4x2': 10, '2x2': 2, '2x1': 2, '1x1': 1 })
  assert.equal(layouts['4x2'].arrangement, 'balanced')
  assert.equal(layouts['2x2'].arrangement, 'stack')
})

test('every template fills its footprints with layouts that validate (ADR-032)', async () => {
  const { templates, setting: name } = await import('@haku/sdk')
  const { v2StandardCapabilities, v2WidgetPackageSchemaFor, v2LayoutShape } = await import('@haku/contracts')
  const set = (arg, schema) => ({ args: { type: 'object', properties: { [arg]: schema }, required: [arg] } })
  const level = { type: 'integer', minimum: 0, maximum: 100 }
  const registry = {
    ...v2StandardCapabilities,
    'test.dimmer.v1': { report: { type: 'object', properties: { isOn: { type: 'boolean' }, level, mixed: { type: 'boolean' }, count: { type: 'string', maxLength: 12 } }, required: ['isOn'] },
      actions: { setPower: set('isOn', { type: 'boolean' }), setLevel: set('level', level), activate: { args: { type: 'object', properties: {} } } } },
    'test.setpoint.v1': { report: { type: 'object', properties: { target: { type: 'number' } }, required: ['target'] }, actions: { setTarget: set('target', { type: 'number', minimum: 5, maximum: 35 }) } },
    'test.mode.v1': { report: { type: 'object', properties: { mode: { type: 'string', maxLength: 8 }, modes: { type: 'array', maxItems: 8, items: { type: 'string', maxLength: 8 } } }, required: ['mode'] }, actions: { setMode: set('mode', { type: 'string', maxLength: 8, enum: ['auto', 'cool'] }) } },
  }
  const label = name('label')
  const cases = [
    ['test.dimmer.v1', templates.Switch({ input: 'x', value: bind('x.isOn'), name: label, icon: 'lightbulb', group: { mixed: bind('x.mixed'), count: bind('x.count') } }), ['1x1', '2x1', '2x2']],
    ['test.dimmer.v1', templates.IconSwitch({ input: 'x', value: bind('x.isOn'), name: label, icon: 'lock' }), ['1x1', '2x1', '2x2']],
    ['test.dimmer.v1', templates.Button({ input: 'x', action: 'activate', name: label, icon: 'bedtime', detail: 'Scene' }), ['1x1', '2x1', '2x2']],
    ['test.dimmer.v1', templates.Slider({ input: 'x', action: 'setLevel', value: bind('x.level'), range: { min: 0, max: 100 }, name: label, icon: 'lightbulb', tap: { action: 'setPower', value: bind('x.isOn') } }), ['1x2', '2x2', '2x1', '4x1']],
    ['test.setpoint.v1', templates.Stepper({ input: 'x', action: 'setTarget', value: bind('x.target'), range: { min: 5, max: 35, step: 0.5 }, name: label, unit: '°' }), ['2x1', '2x2']],
    ['test.mode.v1', templates.Mode({ input: 'x', action: 'setMode', value: bind('x.mode'), options: 'x.modes', labels: { auto: 'Auto', cool: 'Cool' } }), ['4x1']],
    ['test.setpoint.v1', templates.Readout({ label, value: bind('x.target') }), ['2x1', '2x2']],
    ['media.playback.v1', templates.Media({ input: 'x' }), ['4x2']],
    ['climate.control.v1', templates.Climate({ input: 'x', name: label, modes: name('modes') }), ['2x1', '2x2', '4x2', '4x4']],
    ['weather.forecast.v1', templates.WeatherNow({ input: 'x', name: label }), ['2x1', '4x1', '2x2']],
    ['weather.forecast.v1', templates.HourlyForecast({ input: 'x', name: label }), ['2x2', '4x2', '2x4']],
    ['weather.forecast.v1', templates.DailyForecast({ input: 'x', name: label }), ['2x2', '4x2', '2x4', '6x3']],
    ['weather.forecast.v1', templates.Forecast({ input: 'x', name: label }), ['4x4', '4x6']],
  ]
  for (const [capability, layouts, footprints] of cases) {
    assert.deepEqual(Object.keys(layouts), footprints)
    const pkg = { formatVersion: 2, key: 'test.template', release: '1.0.0', title: 'Template', inputs: { x: { capability } }, settings: { label: { kind: 'text', label: 'Name', default: 'Hall' }, modes: { kind: 'list', label: 'Modes', of: { choices: [{ value: 'cool', label: 'Cool', icon: 'ac_unit' }] }, max: 4, default: ['cool'] } },
      layouts: Object.entries(layouts).map(([footprint, root]) => ({ footprint, root })),
      // A template with a More button (Climate) opens the package's drawer, so its package declares one.
      ...(JSON.stringify(layouts).includes('"type":"more"') ? { drawer: { sections: [{ rows: [{ kind: 'toggle', label: 'Power', input: 'x', action: 'setPower', value: bind('x.isOn') }] }] } } : {}) }
    const result = v2WidgetPackageSchemaFor(registry).safeParse(pkg)
    assert.ok(result.success, `${capability} ${JSON.stringify(result.error?.issues)}`)
    // Controls one row or one column tall are capsules; everything else is a rounded rect.
    for (const footprint of footprints) {
      // Weather is information, not a control, so its one-row tiles stay standard.
      const thin = footprint.split('x').includes('1') && capability !== 'test.mode.v1' && capability !== 'weather.forecast.v1' && !(capability === 'test.setpoint.v1' && layouts[footprint].type === 'stack')
      assert.equal(v2LayoutShape(pkg, footprint), thin ? 'capsule' : 'standard', `${capability} ${footprint}`)
    }
  }
  assert.deepEqual(Object.keys(templates.only(templates.Switch({ input: 'x', value: true, name: 'A', icon: 'lightbulb' }), '2x1')), ['2x1'])
})

test('Weather and Media tiles are tinted by their data, with a fallback colour', () => {
  const weather = { formatVersion: 2, key: 'test.weather', release: '1.0.0', title: 'Weather', inputs: { x: { capability: 'weather.forecast.v1' } }, settings: {},
    palette: templates.weatherPalette, container: templates.weatherContainer('x'),
    layouts: Object.entries(templates.WeatherNow({ input: 'x', name: 'Home' })).map(([footprint, root]) => ({ footprint, root })) }
  const parsed = schemaFor(standardCapabilities).safeParse(weather)
  assert.ok(parsed.success, JSON.stringify(parsed.error?.issues))
  assert.deepEqual(Object.keys(templates.weatherColors).sort(), [...v2WeatherConditions].sort(), 'every condition has a colour')
  assert.deepEqual(Object.keys(templates.weatherWords).sort(), [...v2WeatherConditions].sort(), 'every condition has words')
  assert.equal(templates.mediaContainer('media').background.fallback.palette, 'media')
})

test('defineWidget turns setting helpers into declarations', () => {
  const fixed = [{ value: 'a', label: 'A' }, { value: 'b', label: 'B', icon: 'lightbulb' }]
  const widget = defineWidget({
    key: 'example.settings', release: '1.0.0', title: 'Settings',
    settings: {
      name: text('Name', 'Lamp'),
      note: text('Note', '', { multiline: true, maxLength: 512 }),
      place: text('Place', null, { nullable: true }),
      count: number('Count', 3, { min: 1, max: 9, step: 1 }),
      limit: number('Limit', null, { nullable: true }),
      on: toggle('Show meter', true),
      mode: choice('Mode', fixed, 'a'),
      maybe: choice('Maybe', fromInput('light', 'modes'), null, { nullable: true }),
      symbol: icon('Icon', 'power'),
      cycle: hourCycle('Clock', 'h23'),
      picks: list('Picks', fixed, { max: 2, min: 1, default: ['a'], offeredBy: { input: 'light', field: 'modes' } }),
    },
    layouts: { '2x2': VStack([Label(setting('name'))]) },
  })
  assert.deepEqual(widget.package.settings, {
    name: { kind: 'text', label: 'Name', default: 'Lamp' },
    note: { kind: 'text', label: 'Note', default: '', multiline: true, maxLength: 512 },
    place: { kind: 'text', label: 'Place', default: null, nullable: true },
    count: { kind: 'number', label: 'Count', default: 3, min: 1, max: 9, step: 1 },
    limit: { kind: 'number', label: 'Limit', default: null, nullable: true },
    on: { kind: 'toggle', label: 'Show meter', default: true },
    mode: { kind: 'choice', label: 'Mode', choices: fixed, default: 'a' },
    maybe: { kind: 'choice', label: 'Maybe', choices: { from: { input: 'light', field: 'modes' } }, default: null, nullable: true },
    symbol: { kind: 'icon', label: 'Icon', default: 'power' },
    cycle: { kind: 'hourCycle', label: 'Clock', default: 'h23' },
    picks: { kind: 'list', label: 'Picks', of: { choices: fixed }, max: 2, min: 1, default: ['a'], offeredBy: { input: 'light', field: 'modes' } },
  })
  assert.equal('settingDefaults' in widget.package, false)
  assert.deepEqual(fromInput('light', 'modes'), { from: { input: 'light', field: 'modes' } })
})

const builtInDefaults = {
  'haku.light': { label: 'Light', showLevelMeter: true },
  'haku.clock': { label: 'Clock', caption: '', hourCycle: 'auto', background: true },
  'haku.date': { label: 'Date', background: true },
  'haku.text': { label: 'Text', title: 'Note', body: 'A short message for everyone who uses this display.' },
  'haku.media': { label: 'Now playing', powerButton: false, sourceLabel: false },
  'haku.calendar': { label: 'Calendar', days: '1' },
  'haku.climate': { label: 'Living Room', modes: ['auto', 'heat', 'fan_only', 'cool'], modeIcons: {}, fanIcons: {}, swingIcons: {}, swingHorizontalIcons: {} },
  'haku.weather': { label: 'Weather' },
  'haku.switch': { label: 'Switch', icon: 'power_settings_new' },
  'haku.icon-switch': { label: 'Switch', icon: 'power' },
  'haku.slider': { label: 'Slider', icon: 'lightbulb' },
  'haku.stepper': { label: 'Stepper' },
  'haku.button': { label: 'Button', icon: 'play_arrow' },
  'haku.mode': { label: 'Segmented Control', show: 'both', options: null, icons: {} },
  'haku.readout': { label: 'Readout', icon: 'speed', digits: 'auto' },
  'haku.status': { label: 'Status', icon: 'monitoring' },
  'haku.blind': { label: 'Blind' },
  'haku.cover': { label: 'Cover', icon: 'blinds' },
  'haku.garage': { label: 'Garage', icon: 'garage_home' },
  'haku.lamp': { label: 'Light', icon: 'lightbulb' },
  'haku.warmth': { label: 'Warmth', icon: 'sunny' },
  'haku.fan': { label: 'Fan', icon: 'mode_fan' },
  'haku.forecast': { label: 'Forecast' },
  'haku.hourly': { label: 'Hourly forecast' },
  'haku.daily': { label: 'Daily forecast' },
}

test('every built-in declares its settings', () => {
  for (const { package: pkg } of Object.values(builtins)) {
    const defaults = builtInDefaults[pkg.key]
    assert.deepEqual(Object.keys(pkg.settings).sort(), Object.keys(defaults).sort(), pkg.key)
    assert.deepEqual(v2SettingDefaults(pkg.settings), defaults, pkg.key)
    assert.deepEqual(validate(pkg), [], pkg.key)
  }
})

test('includes and format.capitalize build expressions', async () => {
  const { includes } = await import('@haku/sdk')
  assert.deepEqual(includes(bind('climate.modes'), 'cool'), { op: 'includes', list: { bind: 'climate.modes' }, value: 'cool' })
  assert.deepEqual(format.capitalize(bind('climate.mode')), { op: 'format', value: { bind: 'climate.mode' }, style: 'capitalize' })
})

test('Repeat takes a bind or an expression for its items, and a where', () => {
  const where = { op: 'compare', cmp: 'ne', args: [{ bind: 'item' }, 'off'] }
  assert.deepEqual(Repeat('control.modes', 4, Text('x')).items, { bind: 'control.modes' })
  const items = { op: 'default', args: [{ bind: 'setting.modes' }, { bind: 'control.modes' }] }
  const node = Repeat(items, 4, Icon({ item: 'icon' }), { where })
  assert.deepEqual([node.items, node.where, node.template.icon], [items, where, { item: 'icon' }])
})

test('ListStepper builds a stepper over options, and Stepper keeps its range', async () => {
  const { ListStepper, Stepper } = await import('@haku/sdk')
  const fan = ListStepper('climate', 'setFanMode', { bind: 'climate.fanMode' }, 'climate.fanModes', { presentation: 'split', caption: 'Fan mode', controls: 'leading' })
  assert.deepEqual(fan, { type: 'stepper', presentation: 'split', caption: 'Fan mode', controls: 'leading', input: 'climate', action: 'setFanMode',
    value: { bind: 'climate.fanMode' }, options: { bind: 'climate.fanModes' } })
  assert.equal(Stepper('x', 'setTarget', { bind: 'x.target' }, { min: 1, max: 5 }).step, 1)
})

// Climate 1.2.0 (ADR-035): the Owner's mode chips and the 4×4.
const findNodes = (node, test, found = []) => {
  if (node === null || typeof node !== 'object') return found
  if (Array.isArray(node)) { node.forEach(child => findNodes(child, test, found)); return found }
  if (node.type !== undefined && test(node)) found.push(node)
  Object.values(node).forEach(child => findNodes(child, test, found))
  return found
}

test('the compact built-ins opt into two name lines on the audited footprints', () => {
  const twoLineFootprints = {
    switch: ['2x1', '2x2'], 'icon-switch': ['2x1', '2x2'], button: ['2x1', '2x2'], slider: ['2x1', '2x2'],
    stepper: ['2x2'], readout: ['2x2'], weather: ['2x2'],
  }
  for (const [key, expected] of Object.entries(twoLineFootprints)) {
    const { package: pkg } = builtins[key]
    const names = pkg.layouts.filter(({ root }) => findNodes(root, node => node.type === 'text' && node.lines === 2 &&
      ['title', 'caption'].includes(node.role) && JSON.stringify(node.text).includes('setting.label')).length > 0)
    assert.deepEqual(names.map(layout => layout.footprint).sort(), expected, key)
    assert.deepEqual(pkg.layouts.filter(({ root }) => root.contentLayout === 'named').map(layout => layout.footprint),
      key === 'stepper' ? ['2x2'] : expected.includes('2x1') ? ['2x1'] : [], key)
  }
  const original = templates.Switch({ input: 'light', value: bind('light.isOn'), name: setting('label'), icon: 'lightbulb' })
  assert.deepEqual(findNodes(original['2x1'], node => node.role === 'title').map(node => node.lines), [1])
  assert.equal(original['2x1'].contentLayout, undefined)
})

test('climate declares modes without off', () => {
  const { package: pkg } = builtins.climate
  assert.equal(pkg.release, '1.5.0')
  assert.deepEqual(pkg.settings.modes, {
    kind: 'list', label: 'Modes', max: 4, default: ['auto', 'heat', 'fan_only', 'cool'], offeredBy: { input: 'climate', field: 'modes' },
    of: { choices: [
      { value: 'auto', label: 'Auto', icon: 'thermostat_auto' }, { value: 'heat', label: 'Heat', icon: 'local_fire_department' }, { value: 'cool', label: 'Cool', icon: 'ac_unit' },
      { value: 'heat_cool', label: 'Heat/Cool', icon: 'swap_vert' }, { value: 'dry', label: 'Dry', icon: 'water_drop' }, { value: 'fan_only', label: 'Fan', icon: 'mode_fan' },
    ] },
  })
  assert.ok(!pkg.settings.modes.of.choices.some(choice => choice.value === 'off'))
  assert.deepEqual(pkg.layouts.map(layout => layout.footprint), ['4x4', '4x2', '2x2', '2x1'])
  assert.deepEqual(builtins.climate.preview.actions.climate, ['setPower', 'setTarget', 'setMode', 'setFanMode', 'setSwing', 'setSwingHorizontal'])
  const { modes, fanModes } = builtins.climate.preview.inputs.climate
  for (const mode of ['auto', 'heat', 'fan_only', 'cool']) assert.ok(modes.includes(mode))
  assert.ok(fanModes.length > 0)
  const fanStepper = JSON.stringify(pkg.layouts.find(layout => layout.footprint === '4x4'))
  assert.ok(fanStepper.includes('"labels":{"medium":"Mid"}'), 'the fan stepper shows medium as Mid')
})

test('Climate 1.4.x opens power, target, mode, fan and swing in its drawer', () => {
  const { package: pkg } = builtins.climate
  assert.deepEqual(pkg.drawer.sections.map(section => section.label), [undefined, 'Mode', 'Fan', 'Swing'])
  const layout = footprint => pkg.layouts.find(each => each.footprint === footprint)
  for (const footprint of ['4x2', '4x4', '2x2']) {
    assert.equal(findNodes(layout(footprint), node => node.type === 'more').length, 1, `${footprint} has one More button`)
    assert.equal(findNodes(layout(footprint), node => node.type === 'icon' && JSON.stringify(node).includes('settings')).length, 0, `${footprint} has no gear`)
  }
  for (const footprint of ['2x1']) assert.equal(findNodes(layout(footprint), node => node.type === 'more').length, 0)
  const [top, mode, fan, swing] = pkg.drawer.sections
  // Every setting the tile has is in the drawer too, so the 2×2 and 2×1 can set the target.
  assert.deepEqual(top.rows.map(row => [row.kind, row.label, row.action]), [['toggle', 'Power', 'setPower'], ['stepper', 'Target', 'setTarget']])
  assert.deepEqual(top.rows[1].limits, { min: { bind: 'climate.min' }, max: { bind: 'climate.max' }, step: { bind: 'climate.step' } })
  // One icon setting per choice, read the same way as a segmented control's (pick, then reported, then fixed).
  // The 4×4 mode chips read the same setting, so a mode shows one icon on the tile and in the drawer.
  const chips = findNodes(layout('4x4'), node => node.type === 'button' && node.action === 'setMode')
  assert.ok(chips.length > 0)
  for (const chip of chips) assert.deepEqual(chip.icon, { item: 'icon', setting: 'modeIcons' })
  assert.deepEqual([mode.rows[0].iconSetting, fan.rows[0].iconSetting, ...swing.rows[0].rows.map(row => row.iconSetting)],
    ['modeIcons', 'fanIcons', 'swingIcons', 'swingHorizontalIcons'])
  for (const [key, field] of [['modeIcons', 'modes'], ['fanIcons', 'fanModes'], ['swingIcons', 'swingModes'], ['swingHorizontalIcons', 'swingHorizontalModes']]) {
    assert.deepEqual(pkg.settings[key].of, { choices: { from: { input: 'climate', field } } }, key)
  }
  assert.deepEqual(mode.rows[0].labels, { auto: 'Auto', heat: 'Heat', cool: 'Cool', heat_cool: 'Heat/Cool', dry: 'Dry', fan_only: 'Fan' })
  assert.deepEqual(fan.rows[0].labels, { medium: 'Mid' })
  assert.deepEqual(swing.rows[0].rows.map(row => [row.label, row.action, row.options]), [
    ['Up/down', 'setSwing', { bind: 'climate.swingModes' }], ['Left/right', 'setSwingHorizontal', { bind: 'climate.swingHorizontalModes' }]])
  assert.deepEqual(validate(pkg), [])
})

test('climate 2×2 is the 4×2 left half, and 2×1 an icon switch for power (HAK-143)', () => {
  const layout = footprint => builtins.climate.package.layouts.find(each => each.footprint === footprint).root
  // The 2×2 is the 4×2's left half alone: power chip and More on top, the name and state below, and no stepper.
  assert.deepEqual(layout('2x2'), layout('4x2').children[0])
  assert.equal(findNodes(layout('2x2'), node => node.type === 'more').length, 1)
  assert.equal(findNodes(layout('2x2'), node => node.type === 'stepper').length, 0)
  // The 2×1 is laid out as the Icon Switch: the tile toggles power, a mode glyph beside the name and state.
  const icon = layout('2x1')
  assert.equal(icon.type, 'toggle')
  assert.equal(icon.action, 'setPower')
  assert.equal(icon.presentation, 'chip')
  const [row] = icon.content
  assert.equal(row.type, 'stack')
  const glyphs = row.children.filter(node => node.type === 'icon').map(node => node.icon.name)
  assert.deepEqual(glyphs, ['thermostat_auto', 'local_fire_department', 'ac_unit', 'swap_vert', 'water_drop', 'mode_fan', 'power_settings_new'])
  assert.ok(JSON.stringify(row).includes('"bind":"setting.label"'))
  assert.equal(findNodes(icon, node => node.type === 'stepper').length, 0)
})

test('climate names take two lines on 2×1 and 2×2, as the Icon Switch\'s do; 4×4 keeps one', () => {
  const layout = footprint => builtins.climate.package.layouts.find(each => each.footprint === footprint).root
  const titleLines = node => findNodes(node, each => each.type === 'text' && each.role === 'title').map(each => each.lines)
  assert.deepEqual(titleLines(layout('2x1')), [2])
  assert.equal(layout('2x1').contentLayout, 'named')
  assert.deepEqual(titleLines(layout('2x2')), [2])
  assert.deepEqual(titleLines(layout('4x2').children[0]), [2])
  assert.ok(titleLines(layout('4x4')).every(lines => lines === 1))
})

test('a split stepper is a region without content, and a rule is a shape', () => {
  const { package: pkg } = builtins.climate
  const root = pkg.layouts.find(layout => layout.footprint === '4x4').root
  assert.ok(!findNodes(root, node => node.type === 'stepper' && node.content).length)
  assert.equal(findNodes(root, node => node.type === 'shape' && node.shape === 'rule').length, 1)
  assert.ok(v2WidgetPackageSchema.safeParse(pkg).success)
  // Outside a row of regions a split stepper is still rejected.
  const stray = { ...pkg, layouts: [{ footprint: '4x2', root: VStack([findNodes(root, node => node.type === 'stepper' && node.presentation === 'split')[0]]) }] }
  assert.ok(validate(stray).length > 0)
})

test('Segmented Control keeps the Mode identity, orderable options, and original 4×1', () => {
  const { package: pkg } = builtins.mode
  assert.equal(pkg.key, 'haku.mode')
  assert.equal(pkg.release, '1.6.0')
  assert.equal(pkg.title, 'Segmented Control')
  // The Owner may pick an icon for any option the device reports (HAK-151); a pick wins over the device's own.
  assert.deepEqual(pkg.settings.icons, { kind: 'optionIcons', label: 'Icons', of: { choices: { from: { input: 'control', field: 'modes' } } }, default: {} })
  assert.deepEqual(pkg.settings.options, { kind: 'list', label: 'Options', of: { choices: { from: { input: 'control', field: 'modes' } } }, max: 16, default: null })
  assert.deepEqual(pkg.layouts.map(layout => layout.footprint), ['4x1', '4x2', '2x2', '2x1', '1x1'])
  assert.deepEqual(pkg.settings.show, { kind: 'choice', label: 'Show', default: 'both', choices: [
    { value: 'both', label: 'Both' }, { value: 'label', label: 'Label' }, { value: 'icon', label: 'Icon' },
  ] })
  for (const { root } of pkg.layouts) assert.equal(root.showSetting, 'show')
  // A segmented control at the root (HAK-142), keeping the device's text.
  const root = pkg.layouts[0].root
  assert.equal(root.type, 'segmented')
  assert.equal(root.arrangement, undefined)
  assert.equal(root.limit, 5)
  assert.equal(root.case, 'original')
  assert.deepEqual(root.options, { op: 'default', args: [{ bind: 'setting.options' }, { bind: 'control.modes' }] })
  assert.deepEqual(root.where, { op: 'includes', list: { bind: 'control.modes' }, value: { bind: 'item' } })
  // Icons and names come from the device's report (ADR-036, HAK-153): Mode guesses none from option names, so a fan's
  // auto doesn't draw a thermometer. An option with no icon shows its label alone.
  assert.equal(root.show, 'both')
  assert.equal(root.icons, undefined)
  assert.equal(root.labels, undefined)
  assert.equal(root.iconSetting, 'icons')
})

test('optionIcons declares icons picked per option of an input', () => {
  assert.deepEqual(optionIcons('Icons', fromInput('control', 'modes')),
    { kind: 'optionIcons', label: 'Icons', of: { choices: { from: { input: 'control', field: 'modes' } } }, default: {} })
})

test('the climate 4×4 is two halves: the upper content, then the row of regions', () => {
  const root = builtins.climate.package.layouts.find(layout => layout.footprint === '4x4').root
  assert.equal(root.children.length, 2)
  const [top, row] = root.children
  assert.equal(top.axis ?? 'vertical', 'vertical')
  assert.ok(!findNodes(top, node => 'action' in node).filter(node => node.type === 'stepper').length)
  assert.equal(row.axis, 'horizontal')
  assert.equal(findNodes(row, node => node.type === 'stepper').length, 2)
  // "Current" is a sentence-case label, the same style as the stepper captions.
  assert.equal(findNodes(top, node => node.type === 'text' && node.text === 'Current')[0].role, 'label')
})

// A reading of 0° is still a reading: "Current" is shown whenever the unit reports one, not only when it is truthy.
test('the climate current temperature shows for a reading of zero', () => {
  const reported = { op: 'compare', cmp: 'ne', args: [{ bind: 'climate.current' }, null] }
  for (const footprint of ['4x4', '4x2']) {
    const root = builtins.climate.package.layouts.find(layout => layout.footprint === footprint).root
    const readings = findNodes(root, node => (node.type === 'text' || node.type === 'value') && JSON.stringify(node).includes('climate.current'))
    assert.ok(readings.length > 0, footprint)
    // The 4×2 line also yields to the widget's status, so the check may sit inside an `and`.
    for (const node of readings) assert.ok(JSON.stringify(node.when).includes(JSON.stringify(reported)), footprint)
  }
  const root = builtins.climate.package.layouts.find(layout => layout.footprint === '4x4').root
  assert.deepEqual(findNodes(root, node => node.type === 'text' && node.text === 'Current')[0].when, reported)
})

test('Segmented builds a segmented node (HAK-142)', () => {
  assert.deepEqual(Segmented('control', 'setMode', bind('control.mode'), 'control.modes'),
    { type: 'segmented', input: 'control', action: 'setMode', value: { bind: 'control.mode' }, options: { bind: 'control.modes' }, limit: 5 })
  assert.deepEqual(Segmented('control', 'setMode', bind('control.mode'), bind('control.modes'), { limit: 3, icons: { Auto: 'fan' }, show: 'both' }),
    { type: 'segmented', input: 'control', action: 'setMode', value: { bind: 'control.mode' }, options: { bind: 'control.modes' }, limit: 3, icons: { Auto: 'fan' }, show: 'both' })
})

test('defineWidget carries a drawer built from the helpers', () => {
  const swing = Pair(Choice('Up/down', 'climate', 'setSwing', bind('climate.swing'), 'climate.swingModes'),
    Choice('Left/right', 'climate', 'setSwingHorizontal', bind('climate.swingHorizontal'), 'climate.swingHorizontalModes'))
  const { package: pkg } = defineWidget({
    key: 'example.climate', release: '1.0.0', title: 'Climate', inputs: { climate: 'climate.control.v1' },
    layouts: { '4x2': HStack([More(), Toggle('climate', 'setPower', bind('climate.isOn'))]) },
    drawer: { sections: [
      Section('Mode', [Choice('Mode', 'climate', 'setMode', bind('climate.mode'), 'climate.modes', { where: ne(item(), 'off'), labels: { fan_only: 'Fan' } })]),
      Section('Swing', [swing]),
      Section(undefined, [DrawerToggle('Power', 'climate', 'setPower', bind('climate.isOn')), DrawerStepper('Target', 'climate', 'setTarget', bind('climate.target'), { min: 16, max: 30, step: 0.5 }, { unit: '°' })]),
    ] },
  })
  assert.equal(pkg.drawer.sections[1].rows[0].kind, 'pair')
  assert.equal(pkg.drawer.sections[2].rows[1].step, 0.5)
  assert.equal(Object.hasOwn(pkg.drawer.sections[2], 'label'), false)
  assert.deepEqual(More(), { type: 'more' })
  assert.deepEqual(validate(pkg), [])
})

test('defineWidget leaves drawer out when none is given', () => {
  const { package: pkg } = defineWidget({ key: 'example.plain', release: '1.0.0', title: 'Plain', layouts: { '2x2': Text('Hi') } })
  assert.equal(Object.hasOwn(pkg, 'drawer'), false)
})

test('the cover widgets bind cover.position.v1 at the sizes the Controls board draws', () => {
  const sizes = widget => widget.package.layouts.map(layout => layout.footprint)
  for (const widget of [builtins.blind, builtins.cover, builtins.garage]) assert.deepEqual(widget.package.inputs, { cover: { capability: 'cover.position.v1' } })
  assert.deepEqual(sizes(builtins.blind), ['2x2', '2x4'])
  assert.deepEqual(sizes(builtins.cover), ['2x2', '4x1'])
  assert.deepEqual(sizes(builtins.garage), ['2x2', '4x1'])
  const blind = builtins.blind.package.layouts[0].root
  assert.equal(blind.presentation, 'slats')
  assert.equal(blind.stop.action, 'stop')
  const garage = builtins.garage.package.layouts[0].root
  assert.deepEqual(garage.actionCases.cases, { open: 'close', opening: 'stop', closing: 'stop' })
  assert.equal(garage.action, 'open')
  assert.ok(builtins.garage.package.container.attention, 'an open garage door turns amber')
  assert.deepEqual(format.elapsed(bind('cover.since')), { op: 'format', value: { bind: 'cover.since' }, style: 'elapsed' })
})

test('Light binds light.control.v1 and Warmth light.warmth.v1; Light tints the lit tile with the warmth, and list the drawer rows', async () => {
  const { DrawerLevel } = await import('@haku/sdk')
  const sizes = widget => widget.package.layouts.map(layout => layout.footprint)
  assert.deepEqual(builtins.lamp.package.inputs, { light: { capability: 'light.control.v1' } })
  // Only lights with a colour temperature list light.warmth.v1, so Warmth is offered for those alone.
  assert.deepEqual(builtins.warmth.package.inputs, { light: { capability: 'light.warmth.v1' } })
  assert.deepEqual(sizes(builtins.lamp), ['1x1', '2x1', '2x2', '4x1', '4x2'])
  assert.deepEqual(sizes(builtins.warmth), ['4x1', '2x1'])
  assert.deepEqual(builtins.lamp.package.container, { lit: { bind: 'light.isOn' }, litTint: { bind: 'light.warmth.kelvin' } })
  const rows = builtins.lamp.package.drawer.sections.flatMap(section => section.rows)
  assert.deepEqual(rows.map(row => [row.kind, row.action]), [['toggle', 'setPower'], ['level', 'setLevel'], ['level', 'setWarmth'], ['choice', 'setEffect'], ['toggles', 'setMemberPower']])
  assert.equal(rows[2].gradient, 'warmth')
  const warmth = builtins.warmth.package.layouts[0].root
  assert.deepEqual([warmth.type, warmth.action, warmth.gradient, warmth.value], ['slider', 'setWarmth', 'warmth', { bind: 'light.kelvin' }])
  assert.deepEqual(warmth.limits, { min: { bind: 'light.min' }, max: { bind: 'light.max' } })
  assert.deepEqual(DrawerLevel('Warmth', 'light', 'setWarmth', bind('light.warmth.kelvin'), { min: 1000, max: 12000, step: 50 }, { unit: ' K', gradient: 'warmth' }),
    { kind: 'level', label: 'Warmth', input: 'light', action: 'setWarmth', value: { bind: 'light.warmth.kelvin' }, min: 1000, max: 12000, step: 50, unit: ' K', gradient: 'warmth' })
})

// The weather widgets (Now, Hourly, Daily, Forecast) as approved in the December 2026 rework mocks.
const weatherWidgets = { weather: 'haku.weather', hourly: 'haku.hourly', daily: 'haku.daily', forecast: 'haku.forecast' }
const repeatsOver = (root, list) => findNodes(root, node => node.type === 'repeat' && JSON.stringify(node.items) === JSON.stringify({ bind: `weather.${list}` }))

test('weather widgets have the approved sizes', () => {
  const expected = { weather: ['2x1', '4x1', '2x2'], hourly: ['2x2', '4x2', '2x4'], daily: ['2x2', '4x2', '2x4', '6x3'], forecast: ['4x4', '4x6'] }
  for (const [name, footprints] of Object.entries(expected)) {
    const { package: pkg } = builtins[name]
    assert.equal(pkg.key, weatherWidgets[name])
    assert.deepEqual(pkg.layouts.map(layout => layout.footprint), footprints, pkg.key)
    assert.deepEqual(Object.keys(pkg.inputs), ['weather'])
    const parsed = schemaFor(standardCapabilities).safeParse(pkg)
    assert.ok(parsed.success, `${pkg.key} ${JSON.stringify(parsed.error?.issues)}`)
  }
})

test('day lists skip today', () => {
  for (const name of ['daily', 'forecast']) for (const { footprint, root } of builtins[name].package.layouts) {
    const repeats = repeatsOver(root, 'daily')
    assert.ok(repeats.length > 0, `${name} ${footprint} lists days`)
    for (const repeat of repeats) {
      const where = JSON.stringify(repeat.where)
      assert.ok(where?.includes('"dayOffset"') && where.includes('"gte"') && where.includes(',1]'), `${name} ${footprint}: ${where}`)
    }
  }
})

test('list glyphs are medium and filled, header glyphs regular and filled', () => {
  for (const name of Object.keys(weatherWidgets)) for (const { footprint, root } of builtins[name].package.layouts) {
    const listed = [...repeatsOver(root, 'hourly'), ...repeatsOver(root, 'daily')].flatMap(repeat => findNodes(repeat.template, node => node.type === 'icon'))
    for (const icon of listed) assert.deepEqual([icon.size, icon.fill], ['medium', true], `${name} ${footprint}`)
    const all = findNodes(root, node => node.type === 'icon')
    for (const icon of all.filter(icon => !listed.includes(icon))) assert.deepEqual([icon.size, icon.fill], [undefined, true], `${name} ${footprint} header`)
  }
})

test('weather numbers use tabular digits', () => {
  for (const name of Object.keys(weatherWidgets)) for (const { footprint, root } of builtins[name].package.layouts) {
    const numbers = findNodes(root, node => node.type === 'text' && /"style":"(number|percent|hour|hourOfDay)"/.test(JSON.stringify(node.text)))
    for (const node of numbers) assert.equal(node.tabular, true, `${name} ${footprint} ${JSON.stringify(node.text)}`)
  }
})

test('day and hour sections hide without days ahead or hours, and say so', () => {
  for (const name of Object.keys(weatherWidgets)) for (const { footprint, root } of builtins[name].package.layouts) {
    for (const repeat of repeatsOver(root, 'daily')) assert.match(JSON.stringify(repeat.when), /"op":"max".*"where"/, `${name} ${footprint} days`)
    for (const repeat of repeatsOver(root, 'hourly')) assert.deepEqual(repeat.when, { bind: 'weather.hourly.0' }, `${name} ${footprint} hours`)
    if (name === 'hourly') assert.ok(JSON.stringify(root).includes('No hourly forecast'), `${name} ${footprint}`)
    if (name === 'daily') assert.ok(JSON.stringify(root).includes('No daily forecast'), `${name} ${footprint}`)
  }
})

test('Forecast bars span the days shown', () => {
  for (const { footprint, root } of builtins.forecast.package.layouts) {
    const [days] = repeatsOver(root, 'daily')
    for (const bar of findNodes(days.template, node => node.type === 'bar')) {
      for (const end of ['min', 'max']) assert.equal(bar[end].limit, days.limit, `${footprint} ${end}`)
      for (const end of ['min', 'max']) assert.deepEqual(bar[end].where, days.where, `${footprint} ${end}`)
    }
  }
})

test('horizontal hour and day rows run flush with the content edges', () => {
  for (const name of Object.keys(weatherWidgets)) for (const { footprint, root } of builtins[name].package.layouts) {
    for (const repeat of findNodes(root, node => node.type === 'repeat' && node.axis === 'horizontal')) assert.equal(repeat.justify, 'between', `${name} ${footprint}`)
  }
})

test('background declares a removable tile background, and Clock and Date offer one (ADR-032 amendment, bare tiles)', async () => {
  const { background } = await import('@haku/sdk')
  assert.deepEqual(background('Background', true), { kind: 'background', label: 'Background', default: true })
  const clock = Object.values(builtins).find(widget => widget.package.key === 'haku.clock').package
  assert.equal(clock.release, '3.3.0')
  assert.deepEqual(clock.settings.background, { kind: 'background', label: 'Background', default: true })
  const date = Object.values(builtins).find(widget => widget.package.key === 'haku.date').package
  assert.equal(date.release, '3.2.0')
  assert.deepEqual(date.settings.background, { kind: 'background', label: 'Background', default: true })
})

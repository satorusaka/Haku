import assert from 'node:assert/strict'
import { test } from 'node:test'
import { contrastRatio, v2LayoutShape, v2ListItemChoice, v2NodeBudget, v2RepeatItemSetting, v2SettingDefaults, v2SettingValueIssue, v2WidgetPackageSchema, v2WidgetPackageSchemaFor , v2StandardCapabilities as v2StandardCapabilitiesForTest } from '@haku/contracts'

const light = {
  formatVersion: 2, key: 'example.light', release: '2.0.0', title: 'Light',
  inputs: { light: { capability: 'light.power.v1' } },
  settings: { label: { kind: 'text', label: 'Name', default: 'Lamp' } },
  layouts: [
    {
      footprint: '2x2',
      root: {
        type: 'stack', children: [
          { type: 'text', text: { bind: 'setting.label' }, role: 'label' },
          { type: 'value', value: { op: 'format', value: { bind: 'light.level' }, style: 'percent' }, transition: 'numberRoll', accent: true },
          { type: 'toggle', input: 'light', action: 'setPower', value: { bind: 'light.isOn' } },
        ],
      },
    },
    { footprint: '1x1', root: { type: 'toggle', input: 'light', action: 'setPower', value: { bind: 'light.isOn' } } },
  ],
}

const paths = result => result.error?.issues.map(issue => issue.path.join('.'))
const messages = result => result.error?.issues.map(issue => issue.message)
const extension = { 'github.contributions.v1': { report: {
  type: 'object', required: ['total', 'days'], properties: {
    total: { type: 'integer', minimum: 0 },
    days: { type: 'array', maxItems: 371, items: { type: 'object', required: ['date', 'count'], properties: { date: { type: 'string', maxLength: 10 }, count: { type: 'integer', minimum: 0 } } } },
  },
}, actions: { refresh: { args: { type: 'object', properties: {} } } } } }
const contributions = {
  formatVersion: 2, key: 'github.contributions', release: '1.0.0', title: 'Contributions',
  inputs: { contrib: { capability: 'github.contributions.v1' } },
  settings: {},
  palette: { leaf: { light: '#1f6f3d', dark: '#7ee2a0' } },
  layouts: [{
    footprint: '4x2',
    root: {
      type: 'stack', children: [
        { type: 'text', text: { op: 'format', value: { bind: 'contrib.total' }, style: 'number' }, role: 'title', color: { palette: 'leaf' } },
        {
          type: 'gridRepeat', items: { bind: 'contrib.days' }, limit: 371, flow: 'column', lines: 7,
          cell: { type: 'shape', shape: 'roundedSquare', fill: { ramp: { palette: 'leaf' }, step: { op: 'scale', value: { bind: 'item.count' }, domain: [0, 10], steps: 5 }, steps: 5 } },
        },
        { type: 'button', input: 'contrib', action: 'refresh', icon: { name: 'refresh' } },
      ],
    },
  }],
}

test('button disabled expressions are validated against the input', () => {
  const button = { type: 'button', input: 'light', action: 'setPower', args: { isOn: true }, disabled: { bind: 'light.isOn' } }
  const pkg = { ...light, layouts: [{ footprint: '1x1', root: button }] }
  assert.equal(v2WidgetPackageSchema.safeParse(pkg).success, true)
  button.disabled.bind = 'light.unknown'
  const result = v2WidgetPackageSchema.safeParse(pkg)
  assert.ok(paths(result)?.includes('layouts.0.root.disabled'))
})

test('a version 2 package with one layout per footprint validates', () => {
  assert.ok(v2WidgetPackageSchema.safeParse(light).success, JSON.stringify(v2WidgetPackageSchema.safeParse(light).error?.issues))
})

test('number format checks numeric precision expressions and their bind paths', () => {
  const manifest = {
    ...light,
    inputs: { sensor: { capability: 'sensor.number.v1' } },
    layouts: [{ footprint: '1x1', root: { type: 'value',
      value: { op: 'format', style: 'number', value: { bind: 'sensor.value' },
        digits: { op: 'default', args: [{ bind: 'sensor.digits' }, 1] } },
    } }],
  }
  assert.equal(v2WidgetPackageSchema.safeParse(manifest).success, true)
  const formatted = manifest.layouts[0].root.value
  formatted.digits.args[0].bind = 'sensor.unknown'
  assert.ok(paths(v2WidgetPackageSchema.safeParse(manifest))?.includes('layouts.0.root.value.digits.args.0'))
  formatted.digits.args[0].bind = 'sensor.unit'
  assert.ok(messages(v2WidgetPackageSchema.safeParse(manifest))?.includes('Digits must come from a numeric field.'))
  formatted.digits = 6
  assert.equal(v2WidgetPackageSchema.safeParse(manifest).success, true)
  for (const digits of [7, -1, 0.5, '2']) {
    formatted.digits = digits
    assert.equal(v2WidgetPackageSchema.safeParse(manifest).success, false)
  }
  formatted.style = 'percent'
  formatted.digits = { bind: 'sensor.digits' }
  assert.equal(v2WidgetPackageSchema.safeParse(manifest).success, false)
})

test('version 2 does not accept version 1 packages', () => {
  const v1 = { formatVersion: 1, key: 'example.clock', release: '1.0.0', title: 'Clock', footprints: [{ cols: 2, rows: 2 }], inputs: {}, settings: {}, root: { type: 'date', style: 'long' } }
  assert.equal(v2WidgetPackageSchema.safeParse(v1).success, false)
})

test('footprints are declared once each', () => {
  const twice = { ...light, layouts: [light.layouts[0], light.layouts[0]] }
  assert.deepEqual(paths(v2WidgetPackageSchema.safeParse(twice)), ['layouts.1.footprint'])
})

test('capsule widgets only declare one-row or one-column footprints', () => {
  const pill = { ...light, container: { shape: 'capsule' }, layouts: [
    { footprint: '1x1', root: light.layouts[1].root },
    { footprint: '1x2', root: light.layouts[1].root },
    { footprint: '4x1', root: light.layouts[1].root },
  ] }
  assert.ok(v2WidgetPackageSchema.safeParse(pill).success)
  assert.deepEqual(paths(v2WidgetPackageSchema.safeParse({ ...pill, layouts: [light.layouts[0]] })), ['layouts.0.footprint'])
})

test('bindings must name declared inputs, fields and settings', () => {
  const bad = structuredClone(light)
  bad.layouts[0].root.children[0].text = { bind: 'setting.title' }
  bad.layouts[0].root.children[1].value = { bind: 'light.brightness' }
  bad.layouts[0].root.children.push({ type: 'text', text: { bind: 'item.name' }, role: 'body' })
  assert.deepEqual(paths(v2WidgetPackageSchema.safeParse(bad)), [
    'layouts.0.root.children.0.text', 'layouts.0.root.children.1.value', 'layouts.0.root.children.3.text',
  ])
})

test('an icon can draw filled from a bound state, and the binding is checked', () => {
  const good = structuredClone(light)
  good.layouts[0].root.children.push({ type: 'icon', icon: { name: 'lightbulb' }, fill: { bind: 'light.isOn' } })
  assert.ok(v2WidgetPackageSchema.safeParse(good).success)
  const bad = structuredClone(light)
  bad.layouts[0].root.children.push({ type: 'icon', icon: { name: 'lock' }, fill: { bind: 'light.locked' } })
  assert.deepEqual(paths(v2WidgetPackageSchema.safeParse(bad)), ['layouts.0.root.children.3.fill'])
})

test('controls must use an action the capability declares', () => {
  const bad = structuredClone(light)
  bad.layouts[1].root.action = 'toggle'
  assert.deepEqual(messages(v2WidgetPackageSchema.safeParse(bad)), ['light.power.v1 has no action toggle.'])
})

test('extension capabilities validate against the registry the extension supplies', () => {
  assert.deepEqual(messages(v2WidgetPackageSchema.safeParse(contributions)), ['Unknown capability github.contributions.v1.'])
  const schema = v2WidgetPackageSchemaFor({ ...extension })
  const result = schema.safeParse(contributions)
  assert.ok(result.success, JSON.stringify(result.error?.issues))
  const noAction = structuredClone(contributions)
  noAction.layouts[0].root.children[2].action = 'delete'
  assert.deepEqual(messages(schema.safeParse(noAction)), ['github.contributions.v1 has no action delete.'])
})

test('palette colours need light and dark values with readable contrast for text', () => {
  const schema = v2WidgetPackageSchemaFor(extension)
  const faint = structuredClone(contributions)
  faint.palette.leaf = { light: '#d8f5e0', dark: '#7ee2a0' }
  const issues = messages(schema.safeParse(faint))
  assert.equal(issues.length, 1)
  assert.match(issues[0], /leaf has 1\.\d\d:1 contrast in light appearance; text needs at least 3:1/)
  const undeclared = structuredClone(contributions)
  delete undeclared.palette
  assert.deepEqual(paths(schema.safeParse(undeclared)), ['layouts.0.root.children.0.color', 'layouts.0.root.children.1.cell.fill'])
  assert.equal(v2WidgetPackageSchema.safeParse({ ...light, palette: { x: { light: '#fff', dark: '#000000' } } }).success, false)
  assert.ok(contrastRatio('#000000', '#ffffff') > 20)
})

test('render budgets reject oversized layouts with the footprint and limit', () => {
  const many = n => ({ type: 'stack', children: Array.from({ length: n }, () => ({ type: 'spacer' })) })
  assert.equal(v2NodeBudget('1x1'), 32)
  assert.equal(v2NodeBudget('2x2'), 64)
  assert.equal(v2NodeBudget('6x4'), 256)
  const big = { ...light, inputs: {}, layouts: [{ footprint: '1x1', root: { type: 'stack', children: [many(32), many(10)] } }] }
  assert.deepEqual(messages(v2WidgetPackageSchema.safeParse(big)), ['The 1x1 layout has 45 nodes; its budget is 32.'])
  const repeated = structuredClone(contributions)
  repeated.layouts[0].root.children[1].cell = { type: 'stack', children: [{ type: 'spacer' }, { type: 'spacer' }, { type: 'spacer' }, { type: 'spacer' }, { type: 'spacer' }] }
  assert.match(messages(v2WidgetPackageSchemaFor(extension).safeParse(repeated))[0], /renders up to 2230 nodes with repeats; the budget is 1600/)
})

test('nesting depth is bounded before and during validation', () => {
  let deep = { type: 'spacer' }
  for (let i = 0; i < 12; i += 1) deep = { type: 'stack', children: [deep] }
  const result = v2WidgetPackageSchema.safeParse({ ...light, inputs: {}, layouts: [{ footprint: '2x2', root: deep }] })
  assert.deepEqual(messages(result), ['A layout may nest at most 12 levels.'])
  let hostile = { type: 'spacer' }
  for (let i = 0; i < 5000; i += 1) hostile = { type: 'stack', children: [hostile] }
  assert.match(messages(v2WidgetPackageSchema.safeParse({ ...light, layouts: [{ footprint: '2x2', root: hostile }] }))[0], /at most 64 levels of JSON/)
})

test('expressions are bounded', () => {
  let expr = { bind: 'light.isOn' }
  for (let i = 0; i < 32; i += 1) expr = { op: 'not', arg: expr }
  const bad = structuredClone(light)
  bad.layouts[1].root.value = expr
  assert.deepEqual(messages(v2WidgetPackageSchema.safeParse(bad)), ['An expression may use at most 32 operations; this one uses 33.'])
})

test('Full Page layouts declare slots and other layouts cannot', () => {
  const page = { ...light, inputs: {}, layouts: [{
    footprint: 'full', slots: { corner: { footprint: '2x1' } },
    root: { type: 'overlay', children: [{ type: 'time' }, { type: 'slot', slot: 'corner' }] },
  }] }
  assert.ok(v2WidgetPackageSchema.safeParse(page).success)
  const wrongSlot = structuredClone(page)
  wrongSlot.layouts[0].root.children[1].slot = 'top'
  assert.deepEqual(paths(v2WidgetPackageSchema.safeParse(wrongSlot)), ['layouts.0.root.children.1.slot'])
  assert.deepEqual(paths(v2WidgetPackageSchema.safeParse({ ...page, layouts: [{ ...page.layouts[0], footprint: '4x4' }] })), ['layouts.0.slots'])
})

test('bundled icons must be inert SVG and be declared before use', () => {
  const withIcon = { ...light, assets: { icons: { bulb: '<svg viewBox="0 0 24 24"><path d="M0 0h24v24z"/></svg>' } },
    layouts: [{ footprint: '1x1', root: { type: 'icon', icon: { asset: 'bulb' } } }], inputs: {} }
  assert.ok(v2WidgetPackageSchema.safeParse(withIcon).success)
  const unsafe = structuredClone(withIcon)
  unsafe.assets.icons.bulb = '<svg onload="alert(1)"></svg>'
  assert.deepEqual(paths(v2WidgetPackageSchema.safeParse(unsafe)), ['assets.icons.bulb'])
  const missing = structuredClone(withIcon)
  missing.layouts[0].root.icon.asset = 'lamp'
  assert.deepEqual(paths(v2WidgetPackageSchema.safeParse(missing)), ['layouts.0.root.icon.asset'])
})

// ADR-032: surface controls, axis, tap and footprint shapes.
const surfaceSwitch = (extra = {}) => ({
  type: 'toggle', input: 'light', action: 'setPower', value: { bind: 'light.isOn' },
  content: [{ type: 'icon', icon: { name: 'lightbulb' } }, { type: 'text', text: { bind: 'setting.label' }, role: 'label' }], ...extra,
})
const withLayouts = layouts => ({ ...light, layouts })

test('a control at the layout root takes content and draws it on the surface', () => {
  const result = v2WidgetPackageSchema.safeParse(withLayouts([{ footprint: '2x1', root: surfaceSwitch({ presentation: 'chip' }) }]))
  assert.ok(result.success, JSON.stringify(result.error?.issues))
})

test('the named surface layout takes authored content', () => {
  const parse = root => v2WidgetPackageSchema.safeParse(withLayouts([{ footprint: '2x1', root }]))
  assert.ok(parse(surfaceSwitch({ contentLayout: 'named' })).success)
  assert.deepEqual(paths(parse(surfaceSwitch({ contentLayout: 'named', content: undefined }))), ['layouts.0.root.contentLayout'])
  assert.deepEqual(paths(parse(surfaceSwitch({ contentLayout: 'unknown' }))), ['layouts.0.root.contentLayout'])
})

test('only the layout root is a surface control, and its content holds no controls', () => {
  const nested = v2WidgetPackageSchema.safeParse(withLayouts([{ footprint: '2x2', root: { type: 'stack', children: [surfaceSwitch()] } }]))
  assert.deepEqual(paths(nested), ['layouts.0.root.children.0.content'])
  const inner = v2WidgetPackageSchema.safeParse(withLayouts([{ footprint: '2x2', root: surfaceSwitch({
    content: [{ type: 'toggle', input: 'light', action: 'setPower', value: true }],
  }) }]))
  assert.deepEqual(paths(inner), ['layouts.0.root.content.0'])
})

test('a region of the root horizontal stack may be a surface control, and a chip toggle inside a tile takes an icon (HAK-144)', () => {
  const chip = { type: 'toggle', input: 'light', action: 'setPower', value: { bind: 'light.isOn' }, presentation: 'chip', icon: { name: 'power' } }
  const region = v2WidgetPackageSchema.safeParse(withLayouts([{ footprint: '4x2', root: { type: 'stack', axis: 'horizontal', children: [
    { type: 'stack', axis: 'vertical', children: [chip, { type: 'text', text: { bind: 'setting.label' }, role: 'title' }] }, surfaceSwitch(),
  ] } }]))
  assert.ok(region.success, JSON.stringify(region.error?.issues))
  // Deeper than the root's own children is not a region.
  const deep = v2WidgetPackageSchema.safeParse(withLayouts([{ footprint: '4x2', root: { type: 'stack', axis: 'horizontal', children: [
    { type: 'well', children: [surfaceSwitch()] },
  ] } }]))
  assert.deepEqual(paths(deep), ['layouts.0.root.children.0.children.0.content'])
  // An icon belongs to a chip inside a tile; a surface toggle draws its content instead.
  const lit = v2WidgetPackageSchema.safeParse(withLayouts([{ footprint: '2x2', root: { type: 'stack', children: [{ ...chip, presentation: 'lit' }] } }]))
  assert.deepEqual(paths(lit), ['layouts.0.root.children.0.icon'])
  const root = v2WidgetPackageSchema.safeParse(withLayouts([{ footprint: '1x1', root: chip }]))
  assert.deepEqual(paths(root), ['layouts.0.root.icon'])
})

test('a region may also be a child of a horizontal stack directly inside a vertical root (ADR-032 amendment)', () => {
  const message = 'Only children of the root horizontal stack, or of a horizontal stack directly inside a vertical root, can be regions.'
  const messages = result => result.error.issues.map(issue => issue.message)
  const nested = v2WidgetPackageSchema.safeParse(withLayouts([{ footprint: '4x2', root: { type: 'stack', axis: 'vertical', children: [
    { type: 'stack', axis: 'horizontal', children: [surfaceSwitch(), surfaceSwitch()] },
  ] } }]))
  assert.ok(nested.success, JSON.stringify(nested.error?.issues))
  const defaultAxis = v2WidgetPackageSchema.safeParse(withLayouts([{ footprint: '4x2', root: { type: 'stack', children: [
    { type: 'stack', axis: 'horizontal', children: [surfaceSwitch()] },
  ] } }]))
  assert.ok(defaultAxis.success, JSON.stringify(defaultAxis.error?.issues))
  const tooDeep = v2WidgetPackageSchema.safeParse(withLayouts([{ footprint: '4x2', root: { type: 'stack', axis: 'vertical', children: [
    { type: 'stack', axis: 'horizontal', children: [{ type: 'stack', axis: 'vertical', children: [surfaceSwitch()] }] },
  ] } }]))
  assert.deepEqual(paths(tooDeep), ['layouts.0.root.children.0.children.0.children.0.content'])
  assert.deepEqual(messages(tooDeep), [message])
  const underHorizontalRoot = v2WidgetPackageSchema.safeParse(withLayouts([{ footprint: '4x2', root: { type: 'stack', axis: 'horizontal', children: [
    { type: 'stack', axis: 'horizontal', children: [surfaceSwitch()] },
  ] } }]))
  assert.deepEqual(paths(underHorizontalRoot), ['layouts.0.root.children.0.children.0.content'])
  assert.deepEqual(messages(underHorizontalRoot), [message])
})

test('a slider takes an axis and a tap that toggles power with a boolean action', () => {
  const dimmer = { 'test.dimmer.v1': {
    report: { type: 'object', properties: { isOn: { type: 'boolean' }, level: { type: 'integer', minimum: 0, maximum: 100 } }, required: ['isOn'] },
    actions: {
      setPower: { args: { type: 'object', properties: { isOn: { type: 'boolean' } }, required: ['isOn'] } },
      setLevel: { args: { type: 'object', properties: { level: { type: 'integer', minimum: 0, maximum: 100 } }, required: ['level'] } },
    },
  } }
  const schema = v2WidgetPackageSchemaFor(dimmer)
  const slider = tap => ({ ...light, inputs: { light: { capability: 'test.dimmer.v1' } }, layouts: [{ footprint: '2x2', root: {
    type: 'slider', input: 'light', action: 'setLevel', value: { bind: 'light.level' }, min: 0, max: 100, step: 1, axis: 'vertical', tap,
  } }] })
  const ok = schema.safeParse(slider({ action: 'setPower', value: { bind: 'light.isOn' } }))
  assert.ok(ok.success, JSON.stringify(ok.error?.issues))
  const wrong = schema.safeParse(slider({ action: 'setLevel', value: { bind: 'light.isOn' } }))
  assert.deepEqual(paths(wrong), ['layouts.0.root.tap.action'])
})

test('an inline slider is a groove or a bar, and track still validates as the older name for groove (HAK-159)', () => {
  const volume = presentation => ({ ...light, inputs: { media: { capability: 'media.playback.v1' } }, layouts: [{ footprint: '4x2', root: {
    type: 'stack', children: [
      { type: 'text', text: 'Kitchen', role: 'title' },
      { type: 'slider', input: 'media', action: 'setVolume', value: { bind: 'media.volume' }, min: 0, max: 100, step: 1, presentation },
    ],
  } }] })
  for (const presentation of ['groove', 'bar', 'track']) {
    const result = v2WidgetPackageSchema.safeParse(volume(presentation))
    assert.ok(result.success, `${presentation}: ${JSON.stringify(result.error?.issues)}`)
  }
  assert.deepEqual(paths(v2WidgetPackageSchema.safeParse(volume('knob'))), ['layouts.0.root.children.1.presentation'])
})

test('an inline slider takes end glyphs and a vertical axis; a surface slider takes no glyphs (HAK-160)', () => {
  const icons = { low: { name: 'volume_down' }, high: { name: 'volume_up' } }
  const media = root => ({ ...light, inputs: { media: { capability: 'media.playback.v1' } }, layouts: [{ footprint: '2x3', root }] })
  const volume = { type: 'slider', input: 'media', action: 'setVolume', value: { bind: 'media.volume' }, min: 0, max: 100, step: 1, presentation: 'groove' }
  const column = media({ type: 'stack', axis: 'horizontal', children: [
    { type: 'text', text: 'Kitchen', role: 'title' },
    { ...volume, axis: 'vertical', icons },
    { type: 'progress', position: 30, duration: 120, showTimes: true, axis: 'vertical' },
  ] })
  const ok = v2WidgetPackageSchema.safeParse(column)
  assert.ok(ok.success, JSON.stringify(ok.error?.issues))
  const surface = v2WidgetPackageSchema.safeParse(media({ ...volume, icons }))
  assert.deepEqual(paths(surface), ['layouts.0.root.icons'])
  const unknown = v2WidgetPackageSchema.safeParse(media({ type: 'stack', children: [{ ...volume, icons: { ...icons, high: { name: 'no-such-glyph' } } }] }))
  assert.deepEqual(paths(unknown), ['layouts.0.root.children.0.icons.high'])
})

test('a progress seeks through an action that takes one number, named with its input (HAK-161)', () => {
  const media = progress => ({ ...light, inputs: { media: { capability: 'media.playback.v1' } }, layouts: [{ footprint: '4x2', root: {
    type: 'stack', children: [{ type: 'text', text: 'Kitchen', role: 'title' }, { type: 'progress', position: { bind: 'media.position' }, duration: { bind: 'media.duration' }, ...progress }],
  } }] })
  const ok = v2WidgetPackageSchema.safeParse(media({ input: 'media', seek: 'seek', seekable: { bind: 'media.supports.seek' } }))
  assert.ok(ok.success, JSON.stringify(ok.error?.issues))
  assert.deepEqual(paths(v2WidgetPackageSchema.safeParse(media({ seek: 'seek' }))), ['layouts.0.root.children.1.input'])
  assert.deepEqual(paths(v2WidgetPackageSchema.safeParse(media({ input: 'media', seek: 'pause' }))), ['layouts.0.root.children.1.seek'])
  assert.deepEqual(paths(v2WidgetPackageSchema.safeParse(media({ input: 'media', seek: 'rewind' }))), ['layouts.0.root.children.1.seek'])
  assert.deepEqual(paths(v2WidgetPackageSchema.safeParse(media({ input: 'media', seek: 'seek', seekable: { bind: 'media.nothing' } }))), ['layouts.0.root.children.1.seekable'])
})

test('one-row and one-column control layouts are capsules; information layouts stay standard', () => {
  const pkg = withLayouts([
    { footprint: '1x1', root: surfaceSwitch() },
    { footprint: '2x1', root: surfaceSwitch() },
    { footprint: '1x2', root: surfaceSwitch() },
    { footprint: '2x2', root: surfaceSwitch() },
    { footprint: '4x1', root: { type: 'text', text: 'Indoor', role: 'label' } },
    { footprint: '3x1', shape: 'standard', root: surfaceSwitch() },
  ])
  assert.ok(v2WidgetPackageSchema.safeParse(pkg).success, JSON.stringify(v2WidgetPackageSchema.safeParse(pkg).error?.issues))
  assert.deepEqual(['1x1', '2x1', '1x2', '2x2', '4x1', '3x1', 'full'].map(footprint => v2LayoutShape(pkg, footprint)),
    ['capsule', 'capsule', 'capsule', 'standard', 'standard', 'standard', 'standard'])
  const square = v2WidgetPackageSchema.safeParse(withLayouts([{ footprint: '2x2', shape: 'capsule', root: surfaceSwitch() }]))
  assert.deepEqual(paths(square), ['layouts.0.shape'])
})

test('a well holds dense data, and its children count toward the render budget', () => {
  const dot = { type: 'shape', shape: 'circle', fill: 'fill' }
  const well = count => ({ type: 'stack', axis: 'horizontal', children: [
    { type: 'text', text: { bind: 'setting.label' }, role: 'label' },
    { type: 'well', axis: 'horizontal', gap: 2, children: Array.from({ length: count }, () => dot) },
  ] })
  const fits = v2WidgetPackageSchema.safeParse(withLayouts([{ footprint: '2x1', root: well(6) }]))
  assert.ok(fits.success, JSON.stringify(fits.error?.issues))
  const over = v2WidgetPackageSchema.safeParse(withLayouts([{ footprint: '1x1', root: well(30) }]))
  assert.ok(messages(over).some(message => /budget/.test(message)), JSON.stringify(messages(over)))
})

test('a background colour may be an expression over the data, with a palette fallback (tinted Weather and Media)', () => {
  const tinted = (background, palette = { slate: { light: '#3f4b58', dark: '#3f4b58' } }) => ({ ...light, palette, container: { background } })
  const byLevel = { op: 'match', value: { bind: 'light.isOn' }, cases: { true: '#3f78b0' }, otherwise: '#59647a' }
  const ok = v2WidgetPackageSchema.safeParse(tinted({ kind: 'color', color: byLevel, fallback: { palette: 'slate' } }))
  assert.ok(ok.success, JSON.stringify(ok.error?.issues))
  const undeclared = v2WidgetPackageSchema.safeParse(tinted({ kind: 'color', color: { bind: 'light.isOn' }, fallback: { palette: 'night' } }))
  assert.deepEqual(paths(undeclared), ['container.background.fallback'])
  const unknownInput = v2WidgetPackageSchema.safeParse(tinted({ kind: 'color', color: { op: 'match', value: { bind: 'weather.condition' }, cases: { sunny: '#3f78b0' } } }))
  assert.ok(paths(unknownInput)?.some(path => path.startsWith('container.background.color')), JSON.stringify(paths(unknownInput)))
  const empty = v2WidgetPackageSchema.safeParse(tinted({ kind: 'color', color: { op: 'match', value: { bind: 'light.isOn' }, cases: {} } }))
  assert.equal(empty.success, false)
})

test('a button inside a tile may be a pill', () => {
  const pill = presentation => withLayouts([{ footprint: '2x2', root: { type: 'stack', children: [
    { type: 'text', text: 'Lamp', role: 'title' },
    { type: 'button', input: 'light', action: 'setPower', args: { isOn: false }, label: 'Off', icon: { name: 'power' }, presentation },
  ] } }])
  assert.ok(v2WidgetPackageSchema.safeParse(pill('pill')).success, JSON.stringify(v2WidgetPackageSchema.safeParse(pill('pill')).error?.issues))
  assert.equal(v2WidgetPackageSchema.safeParse(pill('round')).success, false)
})

const climateInputs = { control: { capability: 'climate.control.v1' } }
const withSettings = (settings, inputs = climateInputs) => ({ ...light, inputs: { ...light.inputs, ...inputs }, settings: { ...light.settings, ...settings } })
const fixed = [{ value: 'heat', label: 'Heat', icon: 'local_fire_department' }, { value: 'cool', label: 'Cool' }]
const fixedList = { kind: 'list', label: 'Modes', of: { choices: fixed }, max: 4, default: ['heat'] }
const fromList = { kind: 'list', label: 'Modes', of: { choices: { from: { input: 'control', field: 'modes' } } }, max: 4, default: null }

test('a widget declares typed settings', () => {
  const settings = { label: { kind: 'text', label: 'Name', default: 'Climate' }, modes: fixedList, follow: fromList, hours: { kind: 'hourCycle', label: 'Clock', default: 'h12' } }
  const result = v2WidgetPackageSchema.safeParse(withSettings(settings))
  assert.ok(result.success, JSON.stringify(result.error?.issues))
})

test('settingDefaults is no longer accepted', () => {
  const result = v2WidgetPackageSchema.safeParse({ ...light, settingDefaults: { label: 'Lamp' } })
  assert.equal(result.success, false)
  // The old form gets a targeted message, not a bare "unrecognized key".
  assert.deepEqual(result.error.issues.map(issue => [issue.path.join('.'), issue.message]), [['settingDefaults', 'settingDefaults was replaced by settings (see ADR-035)']])
})

test('declarations are checked', () => {
  const bad = (settings, inputs) => assert.equal(v2WidgetPackageSchema.safeParse(withSettings(settings, inputs)).success, false, JSON.stringify(settings))
  bad(Object.fromEntries(Array.from({ length: 33 }, (_, i) => [`s${i}`, { kind: 'toggle', label: 'T', default: true }])))
  bad({ a: { kind: 'text', label: 'x'.repeat(65), default: 'a' } })
  bad({ a: { kind: 'choice', label: 'C', choices: [fixed[0], fixed[0]], default: 'heat' } })
  bad({ a: { kind: 'choice', label: 'C', choices: Array.from({ length: 25 }, (_, i) => ({ value: `v${i}`, label: 'V' })), default: 'v0' } })
  bad({ a: { ...fixedList, max: 17 } })
  bad({ a: { ...fixedList, max: 1, default: ['heat', 'cool'] } })
  bad({ a: { ...fixedList, default: ['steam'] } })
  bad({ a: { kind: 'hourCycle', label: 'Clock', default: 'h24' } })
  bad({ a: { kind: 'icon', label: 'Icon', default: 'not-an-icon' } })
  bad({ a: { kind: 'toggle', label: 'T', default: true, nullable: true } })
  bad({ a: { ...fromList, of: { choices: { from: { input: 'nowhere', field: 'modes' } } } } })
  bad({ a: { ...fromList, of: { choices: { from: { input: 'control', field: 'target' } } } } })
  bad({ a: { ...fromList, offeredBy: { input: 'control', field: 'modes' } } })
  bad({ a: { ...fixedList, offeredBy: { input: 'control', field: 'target' } } })
  bad({ a: { ...fixedList, default: null } })
  const offered = v2WidgetPackageSchema.safeParse(withSettings({ a: { ...fixedList, offeredBy: { input: 'control', field: 'modes' } } }))
  assert.ok(offered.success, JSON.stringify(offered.error?.issues))
})

test('setting values are checked against declarations', () => {
  const list = { ...fixedList, of: { choices: [...fixed, { value: 'off', label: 'Off' }] } }
  assert.equal(v2SettingValueIssue(list, ['heat', 'cool']), null)
  for (const value of [['heat', 'heat'], ['heat', 'cool', 'off', 'a', 'b'], 'heat', ['steam']]) assert.equal(typeof v2SettingValueIssue(list, value), 'string', JSON.stringify(value))
  assert.equal(typeof v2SettingValueIssue({ kind: 'text', label: 'T', default: 'a', maxLength: 64 }, 'x'.repeat(65)), 'string')
  assert.equal(typeof v2SettingValueIssue({ kind: 'number', label: 'N', default: 1, max: 5 }, 7), 'string')
  assert.equal(typeof v2SettingValueIssue({ kind: 'text', label: 'T', default: 'a' }, null), 'string')
  assert.equal(v2SettingValueIssue({ kind: 'text', label: 'T', default: 'a', nullable: true }, null), null)
  assert.equal(v2SettingValueIssue(fromList, ['anything', 'else']), null)
  assert.equal(typeof v2SettingValueIssue(fromList, ['a', 'a']), 'string')
  assert.equal(typeof v2SettingValueIssue(fromList, ['a', 'b', 'c', 'd', 'e']), 'string')
})

test('v2SettingDefaults maps declarations to their defaults', () => {
  assert.deepEqual(v2SettingDefaults({ label: { kind: 'text', label: 'Name', default: 'Lamp' }, modes: fixedList, follow: fromList }), { label: 'Lamp', modes: ['heat'], follow: null })
})

test('an icon reference to a setting needs a declared icon setting', () => {
  const widget = settings => withSettings(settings, {})
  const root = { type: 'icon', icon: { setting: 'glyph' } }
  const make = settings => ({ ...widget(settings), layouts: [{ footprint: '1x1', root }] })
  assert.equal(v2WidgetPackageSchema.safeParse(make({ glyph: { kind: 'text', label: 'Glyph', default: 'local_fire_department' } })).success, false)
  assert.ok(v2WidgetPackageSchema.safeParse(make({ glyph: { kind: 'icon', label: 'Glyph', default: 'local_fire_department' } })).success)
})

test('includes is a boolean over a list, and its list must be a list', () => {
  const withIncluded = (list, settings = {}) => {
    const pkg = structuredClone(withSettings(settings, { climate: { capability: 'climate.control.v1' } }))
    pkg.layouts[0].root.children.push({ type: 'text', text: { op: 'includes', list, value: 'cool' }, role: 'body' })
    return v2WidgetPackageSchema.safeParse(pkg)
  }
  const ok = withIncluded({ bind: 'climate.modes' })
  assert.ok(ok.success, JSON.stringify(ok.error?.issues))
  const fromSetting = withIncluded({ bind: 'setting.modes' }, { modes: fixedList })
  assert.ok(fromSetting.success, JSON.stringify(fromSetting.error?.issues))
  const target = withIncluded({ bind: 'climate.target' })
  assert.equal(target.success, false)
  assert.deepEqual(paths(target), ['layouts.0.root.children.3.text.list'])
  assert.equal(withIncluded({ bind: 'setting.label' }).success, false)
  assert.equal(withIncluded('cool').success, false)
})

test('capitalize is a format style', () => {
  const pkg = structuredClone(light)
  pkg.layouts[0].root.children[0].text = { op: 'format', value: { bind: 'setting.label' }, style: 'capitalize' }
  assert.ok(v2WidgetPackageSchema.safeParse(pkg).success)
})

const repeatPackage = (items, settings, template = { type: 'text', text: { bind: 'item' }, role: 'body' }, extra = {}) => {
  const pkg = structuredClone(withSettings(settings, { control: { capability: 'climate.control.v1' } }))
  pkg.layouts[0].root.children.push({ type: 'repeat', items, limit: 4, template, ...extra })
  return v2WidgetPackageSchema.safeParse(pkg)
}
const optionsList = { ...fixedList, of: { choices: { from: { input: 'control', field: 'modes' } } }, default: null }
const defaultOf = (...args) => ({ op: 'default', args })

test('a repeat takes a default of lists as its items, and a where over the item', () => {
  const ok = repeatPackage(defaultOf({ bind: 'setting.options' }, { bind: 'control.modes' }), { options: optionsList },
    { type: 'text', text: { bind: 'item' }, role: 'body' }, { where: { op: 'compare', cmp: 'ne', args: [{ bind: 'item' }, 'off'] } })
  assert.ok(ok.success, JSON.stringify(ok.error?.issues))
  assert.ok(repeatPackage({ bind: 'control.modes' }, {}).success)
  const mismatched = repeatPackage(defaultOf({ bind: 'setting.options' }, { bind: 'control.target' }), { options: optionsList })
  assert.equal(mismatched.success, false)
  assert.equal(repeatPackage({ op: 'not', arg: true }, {}).success, false)
  assert.equal(repeatPackage(defaultOf({ bind: 'control.modes' }, 'x'), {}).success, false)
  const badWhere = repeatPackage({ bind: 'control.modes' }, {}, undefined, { where: { bind: 'item.nothing' } })
  assert.equal(badWhere.success, false)
})

test('item.label and the item icon need a repeat over a list setting', () => {
  const label = { type: 'text', text: { bind: 'item.label' }, role: 'body' }
  const icon = { type: 'icon', icon: { item: 'icon' } }
  for (const template of [label, icon, { type: 'button', input: 'control', action: 'setMode', args: { mode: { bind: 'item' } }, label: { bind: 'item.label' }, icon: { item: 'icon' } }]) {
    const fixedOk = repeatPackage({ bind: 'setting.modes' }, { modes: fixedList }, template)
    assert.ok(fixedOk.success, JSON.stringify(fixedOk.error?.issues))
    const viaDefault = repeatPackage(defaultOf({ bind: 'setting.modes' }, { bind: 'control.modes' }), { modes: fixedList }, template)
    assert.ok(viaDefault.success, JSON.stringify(viaDefault.error?.issues))
    // Outside a list-setting repeat there is no label or icon of the item.
    assert.equal(repeatPackage({ bind: 'control.modes' }, {}, template).success, false)
    assert.equal(repeatPackage(defaultOf({ bind: 'control.modes' }, { bind: 'setting.modes' }), { modes: fixedList }, template).success, false)
  }
  // A list from an input has a label (the item itself) but no icon.
  assert.ok(repeatPackage({ bind: 'setting.options' }, { options: optionsList }, label).success)
  assert.equal(repeatPackage({ bind: 'setting.options' }, { options: optionsList }, icon).success, false)
  const outside = structuredClone(withSettings({ modes: fixedList }))
  outside.layouts[0].root.children.push(label)
  assert.equal(v2WidgetPackageSchema.safeParse(outside).success, false)
})

test('the item icon may look the item up in an optionIcons setting first', () => {
  const picks = { kind: 'optionIcons', label: 'Icons', of: { choices: { from: { input: 'control', field: 'modes' } } }, default: {} }
  const icon = { type: 'icon', icon: { item: 'icon', setting: 'picks' } }
  const ok = repeatPackage({ bind: 'setting.modes' }, { modes: fixedList, picks }, icon)
  assert.ok(ok.success, JSON.stringify(ok.error?.issues))
  // The setting must be declared, and hold icons per option.
  assert.equal(repeatPackage({ bind: 'setting.modes' }, { modes: fixedList }, icon).success, false)
  const wrongKind = repeatPackage({ bind: 'setting.modes' }, { modes: fixedList, picks: { kind: 'icon', label: 'Icon', default: 'mode_fan' } }, icon)
  assert.equal(wrongKind.success, false)
  // Still only inside a repeat over a list setting of fixed choices.
  assert.equal(repeatPackage({ bind: 'control.modes' }, { picks }, icon).success, false)
})

test('v2RepeatItemSetting finds the list setting a repeat walks', () => {
  assert.equal(v2RepeatItemSetting({ bind: 'setting.modes' }), 'modes')
  assert.equal(v2RepeatItemSetting(defaultOf({ bind: 'setting.modes' }, { bind: 'control.modes' })), 'modes')
  assert.equal(v2RepeatItemSetting(defaultOf({ bind: 'control.modes' }, { bind: 'setting.modes' })), null)
  assert.equal(v2RepeatItemSetting({ bind: 'control.modes' }), null)
  assert.deepEqual(v2ListItemChoice(fixedList, 'heat'), { label: 'Heat', icon: 'local_fire_department' })
  assert.deepEqual(v2ListItemChoice(fixedList, 'cool'), { label: 'Cool' })
  assert.deepEqual(v2ListItemChoice(optionsList, 'auto'), { label: 'auto' })
  assert.equal(v2ListItemChoice({ kind: 'text', label: 'T', default: 'a' }, 'a'), null)
})

const withStepper = stepper => {
  const pkg = structuredClone(withSettings({}, { climate: { capability: 'climate.control.v1' } }))
  pkg.layouts[0].root.children = pkg.layouts[0].root.children.slice(0, 3) // earlier tests push onto the shared fixture
  // A split stepper is a region, so it sits in a row directly inside the vertical root.
  pkg.layouts[0].root.children.push({ type: 'stack', axis: 'horizontal', children: [{ type: 'stepper', input: 'climate', ...stepper }] })
  return v2WidgetPackageSchema.safeParse(pkg)
}
const fan = { action: 'setFanMode', value: { bind: 'climate.fanMode' }, options: { bind: 'climate.fanModes' } }

test('a list stepper takes options in place of min, max and step', () => {
  const ok = withStepper({ ...fan, presentation: 'split', caption: 'Fan mode', controls: 'leading' })
  assert.ok(ok.success, JSON.stringify(ok.error?.issues))
  assert.ok(withStepper(fan).success)
  assert.equal(withStepper({ ...fan, min: 0 }).success, false)
  assert.equal(withStepper({ ...fan, step: 1 }).success, false)
  assert.equal(withStepper({ action: 'setFanMode', value: { bind: 'climate.fanMode' } }).success, false)
  assert.equal(withStepper({ action: 'setTarget', value: { bind: 'climate.target' }, min: 1, max: 5, step: 1, options: { bind: 'climate.fanModes' } }).success, false)
  // The options must be a list of strings, and the action must take a string.
  assert.equal(withStepper({ ...fan, options: { bind: 'climate.target' } }).success, false)
  assert.equal(withStepper({ ...fan, action: 'setTarget' }).success, false)
})

test('a list stepper may name options with labels, and only a list stepper', () => {
  assert.ok(withStepper({ ...fan, labels: { medium: 'Mid' } }).success)
  assert.equal(withStepper({ ...fan, labels: { medium: 'A name far too long' } }).success, false)
  assert.equal(withStepper({ ...fan, labels: Object.fromEntries(Array.from({ length: 17 }, (_, i) => [`m${i}`, 'M'])) }).success, false)
  assert.equal(withStepper({ action: 'setTarget', value: { bind: 'climate.target' }, min: 1, max: 5, step: 1, labels: { 1: 'One' } }).success, false)
})

test('split presentation, caption and controls belong to steppers only, and caption needs split', () => {
  const numeric = { action: 'setTarget', value: { bind: 'climate.target' }, min: 16, max: 30, step: 0.5 }
  assert.ok(withStepper({ ...numeric, presentation: 'split', caption: 'Target' }).success)
  assert.equal(withStepper({ ...numeric, caption: 'Target' }).success, false)
  assert.equal(withStepper({ ...numeric, controls: 'leading' }).success, false)
  // Outside a row of regions a split stepper is rejected, as a control with content is.
  const stray = structuredClone(withSettings({}, { climate: { capability: 'climate.control.v1' } }))
  stray.layouts[0].root.children = stray.layouts[0].root.children.slice(0, 3)
  stray.layouts[0].root.children.push({ type: 'stepper', input: 'climate', ...numeric, presentation: 'split' })
  assert.equal(v2WidgetPackageSchema.safeParse(stray).success, false)
  const toggle = structuredClone(withSettings({}, { climate: { capability: 'climate.control.v1' } }))
  toggle.layouts[0].root.children = toggle.layouts[0].root.children.slice(0, 3)
  toggle.layouts[0].root.children.push({ type: 'toggle', input: 'climate', action: 'setPower', value: { bind: 'climate.isOn' }, presentation: 'split' })
  assert.equal(v2WidgetPackageSchema.safeParse(toggle).success, false)
})

test('general layout options: grow, original case, a small icon, a square image, a low scrim and a layout padding (HAK-145)', () => {
  const media = {
    ...light,
    layouts: [{
      footprint: '4x4', padding: 5,
      background: { kind: 'image', source: { bind: 'light.level' }, scrim: 'low' },
      root: {
        type: 'stack', inset: 2.5, children: [
          { type: 'text', text: 'Now playing', role: 'caption', case: 'original', grow: true },
          { type: 'icon', icon: { name: 'power_settings_new' }, size: 'small' },
          { type: 'image', source: { bind: 'light.level' }, aspect: 'square' },
        ],
      },
    }],
  }
  assert.deepEqual(messages(v2WidgetPackageSchema.safeParse(media)), undefined)
  assert.deepEqual(messages(v2WidgetPackageSchema.safeParse({ ...media, layouts: [{ ...media.layouts[0], background: { ...media.layouts[0].background, scrim: 'edges' } }] })), undefined)
  const bad = structuredClone(media)
  bad.layouts[0].padding = 9
  bad.layouts[0].root.inset = 9
  bad.layouts[0].background.scrim = 'high'
  bad.layouts[0].root.children[0].case = 'upper'
  bad.layouts[0].root.children[1].size = 'large'
  bad.layouts[0].root.children[2].aspect = 'wide'
  assert.deepEqual(paths(v2WidgetPackageSchema.safeParse(bad)).sort(), [
    'layouts.0.background.scrim', 'layouts.0.padding', 'layouts.0.root.children.0.case', 'layouts.0.root.children.1.size', 'layouts.0.root.children.2.aspect', 'layouts.0.root.inset',
  ])
})

// Segmented control (HAK-142): one option from a list, sent as the action's one text argument.
const modeWidget = (root, extra = {}) => ({
  formatVersion: 2, key: 'example.mode', release: '1.0.0', title: 'Mode',
  inputs: { control: { capability: 'control.mode.v1' } },
  settings: { label: { kind: 'text', label: 'Name', default: 'Mode' } },
  layouts: [{ footprint: '4x1', root }],
  ...extra,
})
const segmented = (extra = {}) => ({ type: 'segmented', input: 'control', action: 'setMode', value: { bind: 'control.mode' }, options: { bind: 'control.modes' }, limit: 5, ...extra })
const parse = (pkg, registry) => (registry ? v2WidgetPackageSchemaFor(registry) : v2WidgetPackageSchema).safeParse(pkg)

test('segmented accepts a string action', () => {
  const result = parse(modeWidget(segmented()))
  assert.ok(result.success, JSON.stringify(result.error?.issues))
})

test('segmented accepts a default of a list setting and a list, with where', () => {
  const result = parse(modeWidget(segmented({
    options: { op: 'default', args: [{ bind: 'setting.options' }, { bind: 'control.modes' }] },
    where: { op: 'includes', list: { bind: 'control.modes' }, value: { bind: 'item' } },
  }), { settings: {
    label: { kind: 'text', label: 'Name', default: 'Mode' },
    options: { kind: 'list', label: 'Options', of: { choices: { from: { input: 'control', field: 'modes' } } }, max: 5, default: null },
  } }))
  assert.ok(result.success, JSON.stringify(result.error?.issues))
})

test('segmented rejects an action that takes a number', () => {
  const pkg = modeWidget(segmented({ input: 'level', action: 'setLevel', value: { bind: 'level.level' }, options: { bind: 'control.modes' } }),
    { inputs: { control: { capability: 'control.mode.v1' }, level: { capability: 'control.level.v1' } } })
  const result = parse(pkg)
  assert.equal(result.success, false)
  assert.ok(messages(result).includes('A segmented control sends a text value, so setLevel must take one required argument of that type.'), JSON.stringify(messages(result)))
})

test('segmented accepts enum options inside the argument enum', () => {
  const pkg = modeWidget(segmented({ input: 'climate', value: { bind: 'climate.mode' }, options: { bind: 'climate.modes' } }), { inputs: { climate: { capability: 'climate.control.v1' } } })
  const result = parse(pkg)
  assert.ok(result.success, JSON.stringify(result.error?.issues))
})

const enumRegistry = (items, arg) => ({ 'test.pick.v1': {
  report: { type: 'object', properties: { value: { type: 'string', maxLength: 8, nullable: true }, modes: { type: 'array', maxItems: 8, items } } },
  actions: { set: { args: { type: 'object', properties: { value: arg }, required: ['value'] } } },
} })
const pickWidget = () => modeWidget(segmented({ input: 'pick', action: 'set', value: { bind: 'pick.value' }, options: { bind: 'pick.modes' } }), { inputs: { pick: { capability: 'test.pick.v1' } } })

test('segmented rejects enum options outside the argument enum', () => {
  const result = parse(pickWidget(), enumRegistry({ type: 'string', maxLength: 8, enum: ['a', 'b', 'c'] }, { type: 'string', maxLength: 8, enum: ['a', 'b'] }))
  assert.equal(result.success, false)
  assert.ok(messages(result).includes("pick.modes offers c, which set doesn't take."), JSON.stringify(messages(result)))
})

const argAB = { type: 'string', maxLength: 8, enum: ['a', 'b'] }
const pickWith = (options, settings) => {
  const pkg = modeWidget(segmented({ input: 'pick', action: 'set', value: { bind: 'pick.value' }, options }), { inputs: { pick: { capability: 'test.pick.v1' } } })
  return { ...pkg, settings: { ...pkg.settings, ...settings } }
}

test('segmented rejects fixed list-setting choices the argument enum lacks', () => {
  const m = { kind: 'list', label: 'Modes', max: 2, default: ['a'], of: { choices: [{ value: 'a', label: 'A' }, { value: 'zzz', label: 'Z' }] } }
  const result = parse(pickWith({ bind: 'setting.m' }, { m }), enumRegistry({ type: 'string', maxLength: 8 }, argAB))
  assert.equal(result.success, false)
  assert.ok(messages(result).includes("setting.m offers zzz, which set doesn't take."), JSON.stringify(messages(result)))
})

test('segmented checks every branch of a default, naming the branch', () => {
  const m = { kind: 'list', label: 'Modes', max: 2, default: null, of: { choices: { from: { input: 'pick', field: 'modes' } } } }
  const result = parse(pickWith({ op: 'default', args: [{ bind: 'setting.m' }, { bind: 'pick.modes' }] }, { m }),
    enumRegistry({ type: 'string', maxLength: 8, enum: ['a', 'b', 'c'] }, argAB))
  assert.equal(result.success, false)
  assert.ok(messages(result).includes("pick.modes offers c, which set doesn't take."), JSON.stringify(messages(result)))
})

test('segmented accepts a default whose branches all fit the argument enum', () => {
  const m = { kind: 'list', label: 'Modes', max: 2, default: null, of: { choices: { from: { input: 'pick', field: 'modes' } } } }
  const result = parse(pickWith({ op: 'default', args: [{ bind: 'setting.m' }, { bind: 'pick.modes' }] }, { m }),
    enumRegistry({ type: 'string', maxLength: 8, enum: ['a', 'b'] }, argAB))
  assert.ok(result.success, JSON.stringify(result.error?.issues))
})

test('segmented allows free-text options against an enum argument', () => {
  const result = parse(pickWidget(), enumRegistry({ type: 'string', maxLength: 8 }, { type: 'string', maxLength: 8, enum: ['a', 'b'] }))
  assert.ok(result.success, JSON.stringify(result.error?.issues))
})

test('segmented supports one to ten options and validates the row arrangement', () => {
  for (const limit of [0, 11]) assert.equal(parse(modeWidget(segmented({ limit }))).success, false)
  for (const arrangement of [undefined, 'row', 'stack', 'balanced']) {
    for (const limit of [1, 10]) assert.ok(parse(modeWidget(segmented({ limit, arrangement }))).success)
  }
  assert.equal(parse(modeWidget(segmented({ arrangement: 'other' }))).success, false)
})

const displayChoice = { kind: 'choice', label: 'Show', default: 'both', choices: [
  { value: 'both', label: 'Both' }, { value: 'label', label: 'Label' }, { value: 'icon', label: 'Icon' },
] }

test('segmented showSetting refers to a fixed, non-nullable display choice', () => {
  const pkg = declaration => modeWidget(segmented({ showSetting: 'show', icons: { low: 'mode_fan' } }), { settings: { show: declaration } })
  assert.ok(parse(pkg(displayChoice)).success)
  for (const declaration of [
    { kind: 'text', label: 'Show', default: 'both' },
    { ...displayChoice, choices: { from: { input: 'control', field: 'modes' } } },
    { ...displayChoice, nullable: true, default: null },
    { ...displayChoice, choices: [...displayChoice.choices, { value: 'other', label: 'Other' }] },
  ]) {
    assert.ok(paths(parse(pkg(declaration))).includes('layouts.0.root.showSetting'))
  }
  assert.ok(paths(parse(modeWidget(segmented({ showSetting: 'missing' })))).includes('layouts.0.root.showSetting'))
})

test('a showSetting that can show icons needs an icon source', () => {
  const pkg = show => modeWidget(segmented({ showSetting: 'show' }), { settings: { show } })
  assert.deepEqual(paths(parse(pkg(displayChoice))), ['layouts.0.root.showSetting'])
  assert.ok(parse(pkg({ ...displayChoice, default: 'label', choices: [displayChoice.choices[1]] })).success)
})

test('segmented may not sit in a repeat or in surface content', () => {
  const inRepeat = modeWidget({ type: 'repeat', items: { bind: 'control.modes' }, limit: 2, template: segmented() })
  assert.equal(parse(inRepeat).success, false)
  const inContent = modeWidget({ type: 'button', input: 'control', action: 'setMode', args: { mode: 'auto' }, content: [segmented()] })
  assert.equal(parse(inContent).success, false)
})

test('segmented caps labels and icons at 16, and icons must be Haku icons', () => {
  const many = value => Object.fromEntries(Array.from({ length: 17 }, (_, i) => [`m${i}`, value]))
  assert.equal(parse(modeWidget(segmented({ labels: many('M') }))).success, false)
  assert.equal(parse(modeWidget(segmented({ icons: many('mode_fan'), show: 'icon' }))).success, false)
  assert.equal(parse(modeWidget(segmented({ icons: { Auto: 'not-an-icon' }, show: 'icon' }))).success, false)
  assert.ok(parse(modeWidget(segmented({ labels: { Auto: 'Smart' }, icons: { Auto: 'mode_fan' }, show: 'both' }))).success)
})

test('segmented show icon needs a source of icons', () => {
  const bare = parse(modeWidget(segmented({ show: 'icon' })))
  assert.equal(bare.success, false)
  assert.ok(messages(bare).includes('show icon needs icons, an iconSetting, or options from a list setting whose choices have icons.'), JSON.stringify(messages(bare)))
  assert.ok(parse(modeWidget(segmented({ show: 'icon', icons: { Auto: 'mode_fan' } }))).success)
  const climate = modeWidget(segmented({ input: 'climate', value: { bind: 'climate.mode' }, options: { bind: 'setting.modes' }, show: 'icon' }), {
    inputs: { climate: { capability: 'climate.control.v1' } },
    settings: { modes: { kind: 'list', label: 'Modes', of: { choices: [{ value: 'cool', label: 'Cool', icon: 'ac_unit' }, { value: 'heat', label: 'Heat', icon: 'local_fire_department' }] }, max: 2, default: ['cool', 'heat'] } },
  })
  const result = parse(climate)
  assert.ok(result.success, JSON.stringify(result.error?.issues))
})

test('segmented may keep option text as given with case original', () => {
  assert.ok(parse(modeWidget(segmented({ case: 'original' }))).success)
  assert.equal(parse(modeWidget(segmented({ case: 'upper' }))).success, false)
})

// Icons the Owner picks per option (HAK-151): an optionIcons setting, read by a segmented control's iconSetting.
const optionIcons = { kind: 'optionIcons', label: 'Icons', of: { choices: { from: { input: 'control', field: 'modes' } } }, default: {} }
const withOptionIcons = (node, declaration = optionIcons) => modeWidget(node, { settings: { label: { kind: 'text', label: 'Name', default: 'Mode' }, icons: declaration } })

test('an optionIcons setting maps options from an input to Haku icons', () => {
  const result = parse(withOptionIcons(segmented({ iconSetting: 'icons', show: 'both' })))
  assert.ok(result.success, JSON.stringify(result.error?.issues))
  assert.ok(parse(withOptionIcons(segmented(), { ...optionIcons, default: { Quiet: 'bedtime' } })).success)
  assert.equal(parse(withOptionIcons(segmented(), { ...optionIcons, default: { Quiet: 'not-an-icon' } })).success, false)
  assert.equal(parse(withOptionIcons(segmented(), { ...optionIcons, of: { choices: { from: { input: 'control', field: 'mode' } } } })).success, false)
  assert.equal(parse(withOptionIcons(segmented(), { ...optionIcons, of: { choices: [{ value: 'a', label: 'A' }] } })).success, false)
})

test('optionIcons values are up to 16 options, each a Haku icon', () => {
  assert.equal(v2SettingValueIssue(optionIcons, {}), null)
  assert.equal(v2SettingValueIssue(optionIcons, { Quiet: 'bedtime', 'Level 2': 'mode_fan' }), null)
  assert.equal(typeof v2SettingValueIssue(optionIcons, { Quiet: 'not-an-icon' }), 'string')
  assert.equal(typeof v2SettingValueIssue(optionIcons, ['bedtime']), 'string')
  assert.equal(typeof v2SettingValueIssue(optionIcons, null), 'string')
  assert.equal(typeof v2SettingValueIssue(optionIcons, { ['x'.repeat(65)]: 'bedtime' }), 'string')
  assert.equal(typeof v2SettingValueIssue(optionIcons, Object.fromEntries(Array.from({ length: 17 }, (_, i) => [`m${i}`, 'mode_fan']))), 'string')
  assert.deepEqual(v2SettingDefaults({ icons: optionIcons }), { icons: {} })
})

test('a segmented iconSetting names a declared optionIcons setting', () => {
  const missing = parse(modeWidget(segmented({ iconSetting: 'icons' })))
  assert.equal(missing.success, false)
  assert.ok(messages(missing).includes('Declare setting icons in settings with kind optionIcons.'), JSON.stringify(messages(missing)))
  assert.equal(parse(withOptionIcons(segmented({ iconSetting: 'icons' }), { kind: 'icon', label: 'Icon', default: 'mode_fan' })).success, false)
})

test('show icon is satisfied by an iconSetting', () => {
  const result = parse(withOptionIcons(segmented({ iconSetting: 'icons', show: 'icon' })))
  assert.ok(result.success, JSON.stringify(result.error?.issues))
})

test('an optionIcons setting is read through iconSetting, not bound', () => {
  const result = parse(withOptionIcons({ type: 'text', text: { bind: 'setting.icons' }, role: 'label' }))
  assert.equal(result.success, false)
  assert.ok(messages(result).includes("Setting icons holds icons per option; read it with a segmented control's iconSetting."), JSON.stringify(messages(result)))
})

// The More drawer (HAK-143): rows as data, opened by a `more` node or a long-press.
const choiceRow = (label, action, field, options = {}) =>
  ({ kind: 'choice', label, input: 'climate', action, value: { bind: `climate.${field}` }, options: { bind: `climate.${field}s` }, ...options })
const drawerPackage = (drawer, root = { type: 'stack', children: [{ type: 'more' }, { type: 'toggle', input: 'climate', action: 'setPower', value: { bind: 'climate.isOn' } }] }) => ({
  formatVersion: 2, key: 'example.climate', release: '1.0.0', title: 'Climate',
  inputs: { climate: { capability: 'climate.control.v1' } }, settings: {},
  ...(drawer === undefined ? {} : { drawer }),
  layouts: [{ footprint: '4x2', root }],
})
const climateDrawer = {
  sections: [
    { label: 'Mode', rows: [choiceRow('Mode', 'setMode', 'mode', { where: { op: 'compare', cmp: 'ne', args: [{ bind: 'item' }, 'off'] } })] },
    { label: 'Fan', rows: [choiceRow('Fan', 'setFanMode', 'fanMode', { labels: { medium: 'Mid' } })] },
    { label: 'Swing', rows: [{ kind: 'pair', rows: [choiceRow('Up/down', 'setSwing', 'swing', { options: { bind: 'climate.swingModes' } }), choiceRow('Left/right', 'setSwingHorizontal', 'swingHorizontal', { options: { bind: 'climate.swingHorizontalModes' } })] }] },
    { rows: [
      { kind: 'toggle', label: 'Power', input: 'climate', action: 'setPower', value: { bind: 'climate.isOn' } },
      { kind: 'stepper', label: 'Target', input: 'climate', action: 'setTarget', value: { bind: 'climate.target' }, min: 16, max: 30, step: 0.5, unit: '°' },
    ] },
  ],
}

test('a drawer of choice, pair, stepper and toggle rows validates', () => {
  const result = v2WidgetPackageSchema.safeParse(drawerPackage(climateDrawer))
  assert.equal(result.success, true, JSON.stringify(result.error?.issues))
})

test('a drawer choice follows the segmented enum rule', () => {
  const pkg = drawerPackage({ sections: [{ rows: [{ ...choiceRow('Mode', 'setMode', 'mode'), options: { bind: 'setting.picks' } }] }] })
  pkg.settings = { picks: { kind: 'list', label: 'Picks', of: { choices: [{ value: 'off', label: 'Off' }, { value: 'turbo', label: 'Turbo' }] }, max: 2, default: ['off'] } }
  const result = v2WidgetPackageSchema.safeParse(pkg)
  assert.deepEqual(messages(result), ['setting.picks offers turbo, which setMode doesn\'t take.'])
  assert.deepEqual(paths(result), ['drawer.sections.0.rows.0.options'])
})

test('a drawer choice checks its action exists', () => {
  const result = v2WidgetPackageSchema.safeParse(drawerPackage({ sections: [{ rows: [choiceRow('Mode', 'setNothing', 'mode')] }] }))
  assert.deepEqual(messages(result), ['climate.control.v1 has no action setNothing.'])
})

test('a drawer holds at most 4 sections and 8 rows, a pair counting 2', () => {
  const fan = choiceRow('Fan', 'setFanMode', 'fanMode')
  const sections = Array.from({ length: 5 }, () => ({ rows: [fan] }))
  assert.equal(v2WidgetPackageSchema.safeParse(drawerPackage({ sections })).success, false)
  const pair = { kind: 'pair', rows: [fan, fan] }
  const rows = v2WidgetPackageSchema.safeParse(drawerPackage({ sections: [{ rows: [pair, pair, pair, pair, fan] }] }))
  assert.deepEqual(messages(rows), ['A drawer holds at most 8 rows; a pair counts as 2.'])
  assert.equal(v2WidgetPackageSchema.safeParse(drawerPackage({ sections: [{ rows: [pair, pair, pair, pair] }] })).success, true)
})

test('drawer labels are at most 24 characters', () => {
  const long = 'x'.repeat(25)
  assert.equal(v2WidgetPackageSchema.safeParse(drawerPackage({ sections: [{ label: long, rows: [choiceRow('Fan', 'setFanMode', 'fanMode')] }] })).success, false)
  assert.equal(v2WidgetPackageSchema.safeParse(drawerPackage({ sections: [{ rows: [choiceRow(long, 'setFanMode', 'fanMode')] }] })).success, false)
})

test('a more node needs a drawer', () => {
  const result = v2WidgetPackageSchema.safeParse(drawerPackage(undefined))
  assert.deepEqual(messages(result), ['Declare a drawer for the More button to open.'])
})

test('a layout holds at most one more node', () => {
  const result = v2WidgetPackageSchema.safeParse(drawerPackage(climateDrawer, { type: 'stack', children: [{ type: 'more' }, { type: 'more' }] }))
  assert.deepEqual(messages(result), ['A layout has at most one More button.'])
})

test('a more node may not sit in surface content', () => {
  const root = { type: 'toggle', input: 'climate', action: 'setPower', value: { bind: 'climate.isOn' }, content: [{ type: 'more' }] }
  const result = v2WidgetPackageSchema.safeParse(drawerPackage(climateDrawer, root))
  assert.deepEqual(messages(result), ['A surface control draws its content on the surface; content may not hold controls.'])
})

test('a pair holds two choices', () => {
  const toggle = { kind: 'toggle', label: 'Power', input: 'climate', action: 'setPower', value: { bind: 'climate.isOn' } }
  const result = v2WidgetPackageSchema.safeParse(drawerPackage({ sections: [{ rows: [{ kind: 'pair', rows: [choiceRow('Fan', 'setFanMode', 'fanMode'), toggle] }] }] }))
  assert.equal(result.success, false)
})

// Covers (ADR-033 amendment, ADR-032 amendment): slats and a Stop chip on a surface slider, action cases on a button,
// an indeterminate ring, a chip icon and the attention tone.
const coverWidget = (root, container) => ({
  formatVersion: 2, key: 'example.cover', release: '1.0.0', title: 'Cover', inputs: { cover: { capability: 'cover.position.v1' } }, settings: {},
  ...(container ? { container } : {}), layouts: [{ footprint: '2x2', root }],
})
const slats = (extra = {}) => ({
  type: 'slider', input: 'cover', action: 'setPosition', value: { bind: 'cover.position' }, min: 0, max: 100, step: 1,
  axis: 'vertical', presentation: 'slats', ...extra,
})
const moving = { op: 'compare', cmp: 'eq', args: [{ bind: 'cover.state' }, 'opening'] }

test('slats and a Stop chip go on a vertical surface slider at the root, and Stop takes no arguments', () => {
  assert.equal(v2WidgetPackageSchema.safeParse(coverWidget(slats({ stop: { action: 'stop', when: moving } }))).success, true)
  const horizontal = v2WidgetPackageSchema.safeParse(coverWidget(slats({ axis: 'horizontal' })))
  assert.deepEqual(paths(horizontal), ['layouts.0.root.presentation'])
  const nested = v2WidgetPackageSchema.safeParse(coverWidget({ type: 'stack', children: [slats({ stop: { action: 'stop', when: moving } })] }))
  assert.ok(paths(nested).includes('layouts.0.root.children.0.presentation'))
  assert.ok(paths(nested).includes('layouts.0.root.children.0.stop'))
  const withValue = v2WidgetPackageSchema.safeParse(coverWidget(slats({ stop: { action: 'setPosition', when: moving } })))
  assert.deepEqual(paths(withValue), ['layouts.0.root.stop.args'])
  const unknown = v2WidgetPackageSchema.safeParse(coverWidget(slats({ stop: { action: 'halt', when: moving } })))
  assert.deepEqual(paths(unknown), ['layouts.0.root.stop.action'])
})

test('a button picks its action from cases, each declared by the capability', () => {
  const button = cases => ({ type: 'button', input: 'cover', action: 'open', actionCases: { value: { bind: 'cover.state' }, cases } })
  assert.equal(v2WidgetPackageSchema.safeParse(coverWidget(button({ open: 'close', opening: 'stop', closing: 'stop' }))).success, true)
  const unknown = v2WidgetPackageSchema.safeParse(coverWidget(button({ open: 'shut' })))
  assert.deepEqual(paths(unknown), ['layouts.0.root.actionCases.cases.open.action'])
  const needsValue = v2WidgetPackageSchema.safeParse(coverWidget(button({ open: 'setPosition' })))
  assert.deepEqual(paths(needsValue), ['layouts.0.root.actionCases.cases.open.args'])
  assert.equal(v2WidgetPackageSchema.safeParse(coverWidget(button({}))).success, false, 'give at least one case')
  const missing = v2WidgetPackageSchema.safeParse(coverWidget({ ...button({ open: 'close' }), actionCases: { value: { bind: 'cover.nope' }, cases: { open: 'close' } } }))
  assert.deepEqual(paths(missing), ['layouts.0.root.actionCases.value'])
})

test('an indeterminate ring, a chip icon, the attention tone and elapsed time validate their expressions', () => {
  const tile = (children, container) => coverWidget({ type: 'stack', children }, container)
  const ring = { type: 'ring', value: { bind: 'cover.position' }, indeterminate: { op: 'compare', cmp: 'eq', args: [{ bind: 'cover.position' }, null] } }
  const chip = { type: 'icon', icon: { name: 'garage_home' }, chip: true }
  const since = { type: 'text', role: 'label', text: { op: 'format', value: { bind: 'cover.since' }, style: 'elapsed' } }
  const open = { op: 'compare', cmp: 'eq', args: [{ bind: 'cover.state' }, 'open'] }
  assert.equal(v2WidgetPackageSchema.safeParse(tile([ring, chip, since], { attention: open })).success, true)
  assert.deepEqual(paths(v2WidgetPackageSchema.safeParse(tile([{ ...ring, indeterminate: { bind: 'cover.nope' } }]))), ['layouts.0.root.children.0.indeterminate'])
  assert.deepEqual(paths(v2WidgetPackageSchema.safeParse(tile([chip], { attention: { bind: 'cover.nope' } }))), ['container.attention'])
})

const lightWidget = (root, extra = {}) => ({
  formatVersion: 2, key: 'test.lamp', release: '1.0.0', title: 'Lamp', inputs: { light: { capability: 'light.control.v1' } }, settings: {},
  layouts: [{ footprint: '4x1', root }], ...extra,
})
const warmthSlider = extra => ({ type: 'slider', input: 'light', action: 'setWarmth', value: { bind: 'light.warmth.kelvin' }, min: 1000, max: 12000, step: 50, ...extra })

test('a light tints its lit tile from its warmth, and the warmth slider takes the light\'s range', () => {
  const tint = { lit: { bind: 'light.isOn' }, litTint: { bind: 'light.warmth.kelvin' } }
  const limits = { min: { bind: 'light.warmth.min' }, max: { bind: 'light.warmth.max' } }
  assert.equal(v2WidgetPackageSchema.safeParse(lightWidget(warmthSlider({ gradient: 'warmth', limits }), { container: tint })).success, true)
  assert.deepEqual(paths(v2WidgetPackageSchema.safeParse(lightWidget(warmthSlider(), { container: { litTint: { bind: 'light.nope' } } }))), ['container.litTint'])
  assert.deepEqual(paths(v2WidgetPackageSchema.safeParse(lightWidget(warmthSlider({ limits: { min: { bind: 'light.nope' } } })))), ['layouts.0.root.limits.min'])
  assert.equal(v2WidgetPackageSchema.safeParse(lightWidget(warmthSlider({ gradient: 'rainbow' }))).success, false)
  assert.deepEqual(paths(v2WidgetPackageSchema.safeParse(lightWidget(warmthSlider({ min: 500 })))), ['layouts.0.root.min'], 'setWarmth takes 1000 K and up')
})

test('a drawer level row checks its action, range and limits like a slider', () => {
  const level = extra => ({ kind: 'level', label: 'Warmth', input: 'light', action: 'setWarmth', value: { bind: 'light.warmth.kelvin' }, min: 1000, max: 12000, step: 50, ...extra })
  const withRow = row => lightWidget(warmthSlider(), { drawer: { sections: [{ rows: [row] }] } })
  assert.equal(v2WidgetPackageSchema.safeParse(withRow(level({ unit: ' K', gradient: 'warmth', limits: { min: { bind: 'light.warmth.min' }, max: { bind: 'light.warmth.max' } } }))).success, true)
  assert.deepEqual(paths(v2WidgetPackageSchema.safeParse(withRow(level({ action: 'setEffect' })))), ['drawer.sections.0.rows.0.action'])
  assert.deepEqual(paths(v2WidgetPackageSchema.safeParse(withRow(level({ min: 12000 })))), ['drawer.sections.0.rows.0.min'])
  assert.deepEqual(paths(v2WidgetPackageSchema.safeParse(withRow(level({ limits: { max: { bind: 'light.nope' } } })))), ['drawer.sections.0.rows.0.limits.max'])
})

test('a drawer toggles row reads each item and switches the action\'s one boolean argument besides args', () => {
  const toggles = extra => ({
    kind: 'toggles', label: 'Members', input: 'light', action: 'setMemberPower', items: { bind: 'light.members.items' },
    itemLabel: { bind: 'item.label' }, value: { bind: 'item.isOn' }, args: { member: { bind: 'item.key' } }, ...extra,
  })
  const withRow = row => lightWidget(warmthSlider(), { drawer: { sections: [{ rows: [row] }] } })
  assert.equal(v2WidgetPackageSchema.safeParse(withRow(toggles())).success, true)
  assert.deepEqual(paths(v2WidgetPackageSchema.safeParse(withRow(toggles({ itemLabel: { bind: 'item.nope' } })))), ['drawer.sections.0.rows.0.itemLabel'])
  assert.deepEqual(paths(v2WidgetPackageSchema.safeParse(withRow(toggles({ items: { bind: 'light.nope' } })))), ['drawer.sections.0.rows.0.items'])
  assert.deepEqual(paths(v2WidgetPackageSchema.safeParse(withRow(toggles({ args: {} })))), ['drawer.sections.0.rows.0.action'], 'member must be given')
  assert.deepEqual(paths(v2WidgetPackageSchema.safeParse(withRow(toggles({ args: { member: { bind: 'item.key' }, colour: 'red' } })))), ['drawer.sections.0.rows.0.args.colour'])
  assert.deepEqual(paths(v2WidgetPackageSchema.safeParse(withRow(toggles({ action: 'setLevel', args: {} })))), ['drawer.sections.0.rows.0.action'])
})

test('multi-resource inputs combine only capabilities with a combine rule, and carry no controls', () => {
  const agenda = {
    formatVersion: 2, key: 'example.agenda', release: '1.0.0', title: 'Agenda', settings: {},
    inputs: { calendar: { capability: 'calendar.events.v1', multiple: { max: 8, mode: 'combine' } } },
    layouts: [{ footprint: '2x2', root: { type: 'text', text: { bind: 'calendar.events.0.title' }, role: 'label' } }],
  }
  assert.equal(v2WidgetPackageSchema.safeParse(agenda).success, true)
  assert.deepEqual(paths(v2WidgetPackageSchema.safeParse({ ...agenda, inputs: { calendar: { capability: 'calendar.events.v1', multiple: { max: 9, mode: 'combine' } } } })),
    ['inputs.calendar.multiple.max'])
  assert.deepEqual(paths(v2WidgetPackageSchema.safeParse({ ...agenda, inputs: { calendar: { capability: 'calendar.events.v1', multiple: { max: 4, mode: 'each' } } } })),
    ['inputs.calendar.multiple.mode'])
  const lights = v2WidgetPackageSchema.safeParse({ ...light, inputs: { light: { capability: 'light.power.v1', multiple: { max: 4, mode: 'combine' } } } })
  assert.ok(paths(lights).includes('inputs.light.multiple'))
  assert.ok(messages(lights).includes('Controls act on one resource; this input combines several.'))
})

// Weather widgets (Now, Hourly, Daily, Forecast): flush lists, medium list glyphs, tabular text, hour-of-day labels, digit pads.
const weatherWith = root => ({ ...light, key: 'example.weather', inputs: { weather: { capability: 'weather.forecast.v1' } }, layouts: [{ footprint: '2x2', root }] })
const hourRepeat = extra => ({ type: 'repeat', items: { bind: 'weather.hourly' }, limit: 6, axis: 'horizontal', template: { type: 'text', text: { op: 'format', value: { bind: 'item.time' }, style: 'hour' }, role: 'caption' }, ...extra })

test('repeat takes justify', () => {
  assert.equal(v2WidgetPackageSchema.safeParse(weatherWith(hourRepeat({ justify: 'between' }))).success, true)
  for (const justify of ['start', 'center', 'end']) assert.equal(v2WidgetPackageSchema.safeParse(weatherWith(hourRepeat({ justify }))).success, true)
  assert.deepEqual(paths(v2WidgetPackageSchema.safeParse(weatherWith(hourRepeat({ justify: 'around' })))), ['layouts.0.root.justify'])
})

test('icon size medium', () => {
  assert.equal(v2WidgetPackageSchema.safeParse(weatherWith({ type: 'icon', icon: { name: 'sunny' }, size: 'medium' })).success, true)
  assert.equal(v2WidgetPackageSchema.safeParse(weatherWith({ type: 'icon', icon: { name: 'sunny' }, size: 'large' })).success, false)
})

test('text tabular', () => {
  assert.equal(v2WidgetPackageSchema.safeParse(weatherWith({ type: 'text', text: { bind: 'weather.temperature' }, role: 'label', tabular: true })).success, true)
})

test('format hourOfDay and pad', () => {
  const text = value => ({ type: 'text', text: value, role: 'label' })
  assert.equal(v2WidgetPackageSchema.safeParse(weatherWith(text({ op: 'format', value: { bind: 'weather.rainAt' }, style: 'hourOfDay', pad: 2 }))).success, true)
  assert.equal(v2WidgetPackageSchema.safeParse(weatherWith(text({ op: 'format', value: { bind: 'weather.temperature' }, style: 'number', digits: 0, pad: 2 }))).success, true)
  const percent = v2WidgetPackageSchema.safeParse(weatherWith(text({ op: 'format', value: { bind: 'weather.humidity' }, style: 'percent', pad: 2 })))
  assert.equal(percent.success, false)
  assert.ok(messages(percent).some(message => message.includes('pad')), messages(percent).join('; '))
})

test('format minutes rounds down only for minutes', () => {
  const text = value => ({ type: 'text', text: value, role: 'label' })
  assert.equal(v2WidgetPackageSchema.safeParse(weatherWith(text({ op: 'format', value: { bind: 'weather.rainAt' }, style: 'minutes', round: 'down' }))).success, true)
  const time = v2WidgetPackageSchema.safeParse(weatherWith(text({ op: 'format', value: { bind: 'weather.rainAt' }, style: 'time', round: 'down' })))
  assert.equal(time.success, false)
  assert.ok(messages(time).some(message => message.includes('round')), messages(time).join('; '))
})

test('min and max take where and limit over the list items', () => {
  const ahead = { op: 'compare', cmp: 'gte', args: [{ op: 'format', value: { bind: 'item.time' }, style: 'dayOffset' }, 1] }
  const bar = extra => ({ type: 'bar', value: 1, max: { op: 'max', list: { bind: 'weather.daily' }, field: 'high', ...extra } })
  assert.equal(v2WidgetPackageSchemaFor({ 'weather.forecast.v1': v2StandardCapabilitiesForTest['weather.forecast.v1'] }).safeParse(weatherWith(bar({ where: ahead, limit: 4 }))).success, true)
  const unknown = v2WidgetPackageSchemaFor({ 'weather.forecast.v1': v2StandardCapabilitiesForTest['weather.forecast.v1'] })
    .safeParse(weatherWith(bar({ where: { op: 'compare', cmp: 'gte', args: [{ bind: 'item.nothing' }, 1] } })))
  assert.equal(unknown.success, false)
  assert.equal(v2WidgetPackageSchema.safeParse(weatherWith(bar({ limit: 0 }))).success, false)
})

// Bare tiles (ADR-032 amendment): a widget declares a background setting to let an Owner remove its surface.
const face = {
  formatVersion: 2, key: 'example.face', release: '1.0.0', title: 'Face',
  inputs: {},
  settings: { label: { kind: 'text', label: 'Name', default: 'Face' }, background: { kind: 'background', label: 'Background', default: true } },
  layouts: [{ footprint: '2x2', root: { type: 'stack', children: [{ type: 'text', text: { bind: 'setting.label' }, role: 'label' }] } }],
}

test('a read-only face may declare one background setting', async () => {
  const { v2ShowsBackground } = await import('@haku/contracts')
  assert.equal(v2WidgetPackageSchema.safeParse(face).success, true)
  assert.equal(v2SettingValueIssue(face.settings.background, false), null)
  assert.equal(v2SettingValueIssue(face.settings.background, 'off'), 'Use on or off.')
  assert.equal(v2ShowsBackground(face, {}), true)
  assert.equal(v2ShowsBackground(face, { background: false }), false)
  assert.equal(v2ShowsBackground(light, { background: false }), true)
  const twice = { ...face, settings: { ...face.settings, plain: { kind: 'background', label: 'Plain', default: true } } }
  assert.deepEqual(messages(v2WidgetPackageSchema.safeParse(twice)), ['A widget declares at most one background setting.'])
})

test('a removable background is refused beside lit, controls, drawers and widget backgrounds', () => {
  const lit = { ...face, container: { lit: { bind: 'setting.background' } } }
  assert.match(messages(v2WidgetPackageSchema.safeParse(lit)).join(), /read-only faces; remove container\.lit/)
  const tinted = { ...face, palette: { sky: { light: '#3366aa', dark: '#3366aa' } }, container: { background: { kind: 'color', color: { palette: 'sky' } } } }
  assert.match(messages(v2WidgetPackageSchema.safeParse(tinted)).join(), /container\.background/)
  const control = { ...light, settings: { ...light.settings, background: { kind: 'background', label: 'Background', default: true } } }
  assert.match(messages(v2WidgetPackageSchema.safeParse(control)).join(), /a surface control/)
})

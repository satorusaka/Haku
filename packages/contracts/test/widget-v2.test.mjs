import assert from 'node:assert/strict'
import { test } from 'node:test'
import { contrastRatio, v2NodeBudget, v2WidgetPackageSchema, v2WidgetPackageSchemaFor } from '@haku/contracts'

const light = {
  formatVersion: 2, key: 'example.light', release: '2.0.0', title: 'Light',
  inputs: { light: { capability: 'light.power.v1' } },
  settingDefaults: { label: 'Lamp' },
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
  settingDefaults: {},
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

test('a version 2 package with one layout per footprint validates', () => {
  assert.ok(v2WidgetPackageSchema.safeParse(light).success, JSON.stringify(v2WidgetPackageSchema.safeParse(light).error?.issues))
})

test('version 2 does not accept version 1 packages', () => {
  const v1 = { formatVersion: 1, key: 'example.clock', release: '1.0.0', title: 'Clock', footprints: [{ cols: 2, rows: 2 }], inputs: {}, settingDefaults: {}, root: { type: 'date', style: 'long' } }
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

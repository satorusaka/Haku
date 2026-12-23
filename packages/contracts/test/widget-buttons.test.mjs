import assert from 'node:assert/strict'
import test from 'node:test'
import { button, icon, input, stack, widget } from '../../sdk/src/widgets/index.ts'
import { validateManifest } from '../src/widgets/index.ts'

const cover = input('cover', 'cover.position.v1')
const palette = { warn: { light: '#b86e00', dark: '#f5b83d' } }
const build = node => widget('test.buttons', '1.0.0', 'Buttons', [cover], { '2x2': stack({ axis: 'horizontal' }, node) }, {}, palette)
const press = options => button(undefined, cover.action('stop'),
  Object.fromEntries(Object.entries({ label: 'Stop', shape: 'pill', ...options }).filter(([, value]) => value !== undefined)))
const issue = options => { const [first] = validateManifest(build(press(options))); return first && [first.code, first.path] }

test('every default button validates (HAK-602)', () => {
  for (const shape of ['round', 'pill', 'wide']) for (const look of [undefined, 'accent', 'regular', 'quiet', 'danger']) for (const size of [undefined, 'small'])
    for (const glyph of [undefined, 'stop'])
      assert.deepEqual(validateManifest(build(press({ shape, ...(look ? { look } : {}), ...(size ? { size } : {}), ...(glyph ? { icon: glyph } : {}) }))), [], [shape, look, size, glyph].join())
  assert.equal(issue({ look: 'accent', color: 'warn', icon: 'stop', confirm: true, busy: [{ field: cover.field('state'), equals: 'opening' }],
    disabled: [{ field: cover.field('supports.stop'), equals: false }] }), undefined)
  assert.equal(issue({ confirm: 'Tap again to stop the blind' }), undefined)
})

test('the default content is the icon, the label or both, and a turning glyph while it is busy (HAK-602)', () => {
  const icons = node => node.style.children.filter(child => child.type === 'icon').map(child => child.name)
  const both = press({ icon: 'stop' })
  assert.deepEqual(icons(both), ['stop', 'progress_activity'])
  assert.equal(both.style.children.at(-1).text, 'Stop')
  assert.equal(press({}).style.type, 'text')
  assert.equal(press({ icon: 'stop', shape: 'round' }).style.children.length, 2)
  assert.equal(press({ icon: 'stop', show: 'label' }).style.type, 'text')
  assert.equal(press({ style: () => icon('stop') }).style.type, 'icon')
  // Options for the content don't reach the manifest.
  assert.ok(['icon', 'filled', 'show'].every(key => !(key in both)))
  // Without a shape a button draws only what its style gives it.
  assert.equal(press({ shape: undefined }).style, undefined)
})

test('a look, size, colour or second tap needs a shape, and a colour an accent button (HAK-602)', () => {
  for (const option of [{ look: 'danger' }, { size: 'small' }, { confirm: true }, { busy: [{ field: cover.field('state'), equals: 'opening' }] }])
    assert.deepEqual(issue({ shape: undefined, ...option }), ['INVALID_SHAPE', '/layouts/0/root/children/0/' + Object.keys(option)[0]])
  assert.equal(issue({ emphasis: 'accent' })?.[0], 'INVALID_SHAPE')
  assert.equal(issue({ color: 'warn' })?.[0], 'INVALID_SHAPE')
  assert.deepEqual(issue({ look: 'accent', color: 'nope' }), ['DEFINITION_MISSING', '/layouts/0/root/children/0/color'])
  assert.equal(issue({ busy: [{ field: { ref: 'cover.nope' }, equals: true }] })?.[0], 'FIELD_MISSING')
})
